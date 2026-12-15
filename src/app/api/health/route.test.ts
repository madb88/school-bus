import { describe, expect, it } from "vitest";
import { APP_VERSION } from "@/lib/app-version";
import { GET } from "./route";

describe("GET /api/health", () => {
  it("returns ok and the package version", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      ok: true,
      version: APP_VERSION,
    });
  });
});
