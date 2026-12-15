import { defineConfig } from "@playwright/test";

/** Dedicated port so local smoke runs do not collide with `next dev` / stray servers. */
const port = Number(process.env.PLAYWRIGHT_PORT ?? process.env.PORT ?? 43124);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
  },
  // HTTP/SSR smoke only — no browser binary (cheaper CI, no Chromium on Railway).
  projects: [{ name: "smoke" }],
  webServer: {
    // Preload stubs os.networkInterfaces for sandboxed runners where Next
    // would otherwise crash while printing the LAN listen URL.
    command:
      "node -r ./scripts/patch-os-network.cjs ./node_modules/next/dist/bin/next start",
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(port),
      // Smoke tests assert shell UI, not live schedule data.
      DOWOZY_API_BASE_URL: "",
      BACKEND_API_URL: "",
    },
  },
});
