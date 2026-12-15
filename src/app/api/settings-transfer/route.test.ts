import { beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_TRANSFER_SCHEMA_VERSION } from "@/lib/settings-transfer/types";
import { DELETE, GET, POST } from "./route";

const isTransferStoreConfigured = vi.fn();
const saveTransferPayload = vi.fn();
const peekTransferPayload = vi.fn();
const takeTransferPayload = vi.fn();
const checkTransferCreateRateLimit = vi.fn();
const checkTransferRedeemRateLimit = vi.fn();

vi.mock("@/lib/settings-transfer/store", () => ({
  isTransferStoreConfigured: (...args: unknown[]) =>
    isTransferStoreConfigured(...args),
  saveTransferPayload: (...args: unknown[]) => saveTransferPayload(...args),
  peekTransferPayload: (...args: unknown[]) => peekTransferPayload(...args),
  takeTransferPayload: (...args: unknown[]) => takeTransferPayload(...args),
}));

vi.mock("@/lib/settings-transfer/rate-limit", () => ({
  checkTransferCreateRateLimit: (...args: unknown[]) =>
    checkTransferCreateRateLimit(...args),
  checkTransferRedeemRateLimit: (...args: unknown[]) =>
    checkTransferRedeemRateLimit(...args),
  getClientIpFromHeaders: () => "203.0.113.50",
}));

vi.mock("@/lib/site-metadata", () => ({
  getSiteUrl: () => "https://autobusszkolny.pl",
}));

const validBody = {
  lessonPlan: {
    place: "Zatonie",
    days: { 1: { start: "08:00", end: "14:00" } },
  },
  mzkRoute: {
    boardStopId: "stop-a",
    alightStopId: "stop-b",
    route: "12",
  },
  matchWindowMin: 60,
};

const samplePayload = {
  v: SETTINGS_TRANSFER_SCHEMA_VERSION,
  lessonPlan: validBody.lessonPlan,
  mzkRoute: validBody.mzkRoute,
  matchWindowMin: 60,
  createdAt: "2026-03-15T10:00:00.000Z",
};

function jsonRequest(method: string, body?: unknown, url = "http://localhost/api/settings-transfer") {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("/api/settings-transfer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isTransferStoreConfigured.mockReturnValue(true);
    checkTransferCreateRateLimit.mockResolvedValue({ ok: true });
    checkTransferRedeemRateLimit.mockResolvedValue({ ok: true });
  });

  it("returns 503 when Redis or SETTINGS_TRANSFER_SECRET is missing", async () => {
    isTransferStoreConfigured.mockReturnValue(false);

    const response = await POST(jsonRequest("POST", validBody));
    expect(response.status).toBe(503);
    const json = await response.json();
    expect(json.error).toMatch(/nie jest skonfigurowany/i);
    expect(saveTransferPayload).not.toHaveBeenCalled();
  });

  it("creates a transfer code for a valid payload", async () => {
    saveTransferPayload.mockResolvedValue({ ok: true, ttlSec: 900 });

    const response = await POST(jsonRequest("POST", validBody));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.token).toMatch(/^[A-Z0-9]{8}$/);
    expect(json.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(json.path).toBe(`/przywroc?t=${json.token}`);
    expect(json.url).toBe(`https://autobusszkolny.pl/przywroc?t=${json.token}`);
    expect(json.expiresInSec).toBe(900);
    expect(json.summary).toMatchObject({
      place: "Zatonie",
      hasMzkRoute: true,
      matchWindowMin: 60,
    });
    expect(saveTransferPayload).toHaveBeenCalledWith(
      json.token,
      expect.objectContaining({
        v: SETTINGS_TRANSFER_SCHEMA_VERSION,
        lessonPlan: validBody.lessonPlan,
      }),
    );
  });

  it("rejects an empty plan/route payload", async () => {
    const response = await POST(
      jsonRequest("POST", {
        lessonPlan: { place: null, days: {} },
        mzkRoute: { boardStopId: null, alightStopId: null, route: null },
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Najpierw zapisz plan lekcji albo trasę MZK.",
    });
    expect(saveTransferPayload).not.toHaveBeenCalled();
  });

  it("returns 429 when create rate limit is hit", async () => {
    checkTransferCreateRateLimit.mockResolvedValue({
      ok: false,
      retryAfterSec: 30,
    });

    const response = await POST(jsonRequest("POST", validBody));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(saveTransferPayload).not.toHaveBeenCalled();
  });

  it("peeks a code without consuming it", async () => {
    peekTransferPayload.mockResolvedValue({
      ok: true,
      payload: samplePayload,
      ttlSec: 600,
    });

    const response = await GET(
      new Request("http://localhost/api/settings-transfer?t=AB7K9M2Q"),
    );
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.expiresInSec).toBe(600);
    expect(json.summary).toMatchObject({
      place: "Zatonie",
      hasMzkRoute: true,
    });
    expect(json.payload).toBeUndefined();
    expect(peekTransferPayload).toHaveBeenCalledWith("AB7K9M2Q");
  });

  it("rejects an invalid peek token", async () => {
    const response = await GET(
      new Request("http://localhost/api/settings-transfer?t=ab"),
    );
    expect(response.status).toBe(400);
    expect(peekTransferPayload).not.toHaveBeenCalled();
  });

  it("returns 404 when peeking an unknown code", async () => {
    peekTransferPayload.mockResolvedValue({
      ok: false,
      error: "Kod wygasł albo został już użyty.",
      status: 404,
    });

    const response = await GET(
      new Request("http://localhost/api/settings-transfer?code=AB7K-9M2Q"),
    );
    expect(response.status).toBe(404);
  });

  it("redeems a code and returns the full payload", async () => {
    takeTransferPayload.mockResolvedValue({
      ok: true,
      payload: samplePayload,
    });

    const response = await DELETE(
      new Request("http://localhost/api/settings-transfer?t=AB7K9M2Q", {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.payload).toMatchObject({
      lessonPlan: validBody.lessonPlan,
      mzkRoute: validBody.mzkRoute,
      matchWindowMin: 60,
    });
    expect(json.summary.place).toBe("Zatonie");
    expect(takeTransferPayload).toHaveBeenCalledWith("AB7K9M2Q");
  });

  it("returns 429 when redeem rate limit is hit", async () => {
    checkTransferRedeemRateLimit.mockResolvedValue({
      ok: false,
      retryAfterSec: 12,
    });

    const response = await GET(
      new Request("http://localhost/api/settings-transfer?t=AB7K9M2Q"),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("12");
    expect(peekTransferPayload).not.toHaveBeenCalled();
  });
});
