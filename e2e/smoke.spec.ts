import { expect, test } from "@playwright/test";

/**
 * SSR / HTTP smoke — no browser UI automation.
 * Pages are App Router server components; status + HTML content is enough
 * to catch deploy/bootstrap regressions without Chromium Mach/sandbox issues.
 */

async function expectPage(
  request: import("@playwright/test").APIRequestContext,
  path: string,
  mustInclude: RegExp[],
) {
  const response = await request.get(path);
  expect(response.ok(), `${path} should be OK`).toBeTruthy();
  const html = await response.text();
  for (const pattern of mustInclude) {
    expect(html, `${path} should match ${pattern}`).toMatch(pattern);
  }
}

test.describe("smoke", () => {
  test("home renders the brand shell", async ({ request }) => {
    await expectPage(request, "/", [
      /autobusszkolny\.pl/i,
      /aria-label="Główne"/,
      /href="\/lekcje"/,
    ]);
  });

  test("lesson plan page loads", async ({ request }) => {
    await expectPage(request, "/lekcje", [
      /<h1[^>]*>[\s\S]*Plan lekcji/i,
    ]);
  });

  test("MZK route page loads", async ({ request }) => {
    await expectPage(request, "/mzk", [
      /<h1[^>]*>[\s\S]*Trasa do szkoły/i,
    ]);
  });

  test("login page loads", async ({ request }) => {
    await expectPage(request, "/login", [
      /<h1[^>]*>[\s\S]*Zaloguj się/i,
    ]);
  });

  test("install guide loads", async ({ request }) => {
    await expectPage(request, "/instalacja", [
      /Aplikacja na telefonie lub tablecie/i,
    ]);
  });

  test("health endpoint returns ok JSON", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body).toMatchObject({ ok: true });
    expect(typeof body.version).toBe("string");
    expect(body.version.length).toBeGreaterThan(0);
  });

  test("home links to Plan lekcji and that page responds", async ({
    request,
  }) => {
    const home = await request.get("/");
    expect(home.ok()).toBeTruthy();
    expect(await home.text()).toMatch(/href="\/lekcje"/);

    const lessons = await request.get("/lekcje");
    expect(lessons.ok()).toBeTruthy();
    expect(await lessons.text()).toMatch(/Plan lekcji/i);
  });
});
