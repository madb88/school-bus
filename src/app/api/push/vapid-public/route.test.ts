import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

/** Valid uncompressed P-256 public key (from vapid-key.test.ts). */
const VALID =
  "BA2RgoeKvCjWFPtv_GSwA1jBUXVlKhanYRkYX1cE3l55yf8U1yQjcpoNwYgozjMKhSB40rglSF2dAQzszThCZQw";

describe("GET /api/push/vapid-public", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 503 when no VAPID public key is configured", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");

    const response = await GET();
    expect(response.status).toBe(503);
    const json = await response.json();
    expect(json.error).toMatch(/VAPID_PUBLIC_KEY/i);
  });

  it("returns 503 for a non-public / garbage key", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "not-a-valid-vapid-key");

    const response = await GET();
    expect(response.status).toBe(503);
    const json = await response.json();
    expect(json.error).toMatch(/niepoprawny/i);
    expect(json).toHaveProperty("byteLength");
  });

  it("returns the normalized public key", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", `  "${VALID}"  `);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
    await expect(response.json()).resolves.toEqual({ publicKey: VALID });
  });

  it("falls back to NEXT_PUBLIC_VAPID_PUBLIC_KEY", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", VALID);

    const response = await GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ publicKey: VALID });
  });
});
