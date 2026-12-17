import assert from "node:assert/strict";

/** @param {import("playwright").Browser} browser @param {string} origin @param {number} width */
export async function guestFallback(browser, origin, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const unexpected = [];
  let pilot = false;
  page.setDefaultTimeout(6000);
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (
      url.origin !== origin ||
      url.pathname.startsWith("/api/v1/auth/") ||
      request.method() !== "GET"
    ) {
      unexpected.push(url.pathname);
      return route.abort();
    }
    if (pilot && url.pathname === "/api/account-config")
      return route.fulfill({ json: { enabled: true } });
    if (pilot && url.pathname === "/api/v1/me")
      return route.fulfill({ status: 401, json: {} });
    return route.continue();
  });
  try {
    await publicPages(page, origin);
    pilot = true;
    await page.goto(origin + "/account?status=unavailable");
    await page
      .getByRole("alert")
      .filter({ hasText: /unavailable/i })
      .waitFor();
    await page
      .getByRole("link", { name: /continue as a guest/i })
      .press("Enter");
    await page.waitForURL(origin + "/materials");
    const detail = page.locator("article a[href^='/materials/']").first();
    const href = await detail.getAttribute("href");
    assert.ok(href);
    await detail.press("Enter");
    await page.waitForURL(origin + href);
    await page.locator("h1").first().waitFor();
    assert.doesNotMatch(
      await page.locator("h1").first().innerText(),
      /not found|unavailable/i,
    );
    assert.deepEqual(unexpected, []);
  } finally {
    await page.close();
  }
}

/** @param {import("playwright").Page} page @param {string} origin */
async function publicPages(page, origin) {
  await page.goto(origin + "/account");
  await page.getByText("Accounts are not available.").waitFor();
  for (const path of [
    "/materials",
    "/learning-paths",
    "/events",
    "/programs",
    "/feedback",
    "/report",
  ]) {
    const response = await page.goto(origin + path);
    assert.equal(response?.status(), 200, path);
    await page.locator("h1").first().waitFor();
    assert.equal(await page.locator("a[href*='cilogon']").count(), 0);
  }
}
