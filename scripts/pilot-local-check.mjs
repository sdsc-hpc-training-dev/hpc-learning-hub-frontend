// Run after npm run build. No external traffic or persistent browser profile.
/* global document, innerWidth */
import console from "node:console";
import process from "node:process";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** @param {unknown} data */
function parseRequest(data) {
  assert.ok(data && typeof data === "object");
  return data;
}
const app = next({ dev: false, hostname: "127.0.0.1" });
await app.prepare();
const handler = app.getRequestHandler();
const server = createServer((req, res) => {
  void handler(req, res);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + String(server.address().port);
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 884 },
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(7000);
    let signed = false;
    const base = {
      displayName: "Taylor Kim",
      email: "test@example.test",
      preferencesAvailable: true,
      vocabularyVersion: "pilot-1",
      setupComplete: true,
      additionalEmail: null,
      preferences: { topics: ["python", "linux"], resources: ["expanse"] },
      revision: 1,
    };
    let saved = false;
    const item = {
      id: "test",
      title: "Python for HPC",
      description: "Parallel processing",
      iconKey: "python",
      available: true,
    };
    await page.context().route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/account-config")
        return route.fulfill({ json: { enabled: true } });
      if (!url.pathname.startsWith("/api/v1/")) return route.continue();
      if (!signed) return route.fulfill({ status: 401, json: {} });
      const endpoint = url.pathname.slice(7);
      return reply(route, endpoint);
    });
    /** @param {import('playwright').Route} route @param {string} endpoint */
    async function reply(route, endpoint) {
      const req = route.request();
      if (endpoint === "/auth/logout") {
        assert.equal(req.method(), "POST");
        signed = false;
        return route.fulfill({ status: 204 });
      }
      if (endpoint === "/me")
        return route.fulfill({
          json: {
            id: "test",
            username: "test",
            role: "learner",
            email: null,
            sessionContext: "5d27b38e-2e93-42ba-9521-c1e4ff2c1dad",
          },
        });
      if (endpoint === "/me/profile") return route.fulfill({ json: base });
      if (endpoint === "/me/learning-paths")
        return route.fulfill({
          json: [
            {
              id: "test",
              title: "First path",
              items: [{ materialId: "test", position: 0, material: item }],
            },
          ],
        });
      if (endpoint === "/me/bookmarks")
        return route.fulfill({
          json: saved ? [{ materialId: "test", id: "b" }] : [],
        });
      if (endpoint === "/me/collections/material/test") {
        const data = parseRequest(req.postDataJSON());
        assert.ok("saved" in data);
        saved = data.saved === true;
        return route.fulfill({ json: { revision: 1 } });
      }
      if (endpoint === "/me/collections/query") {
        const data = parseRequest(req.postDataJSON());
        assert.ok("view" in data);
        const { view } = data;
        const items = (view === "saved") === saved ? [{ ...item, saved }] : [];
        return route.fulfill({
          json: {
            items,
            total: items.length,
            page: 1,
            range: [items.length, items.length],
            revision: 1,
            snapshot: "snapshot",
            counts: { material: Number(saved), publicPath: 0, personal: 1 },
          },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    }
    /** @param {string} screen */
    async function check(screen) {
      const size = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
      ]);
      await page.screenshot({
        path: join(tmpdir(), `hub-pilot-${screen}-${String(width)}.png`),
      });
      assert.ok(size[0] <= size[1], screen + " overflow: " + size.join("/"));
    }
    await page.goto(origin + "/account");
    await page.getByText("Sign in with CILogon").waitFor();
    await check("signin");
    signed = true;
    await page.reload();
    await page.getByLabel("Remove Python").waitFor();
    await check("account");
    await page.goto(origin + "/my-learning");
    const star = page.getByRole("button", { name: "Bookmark: Python for HPC" });
    await star.waitFor();
    await check("learning");
    const start = Date.now();
    await star.click();
    await page.locator("#saved-test").waitFor();
    await page.locator("#pilot-jump").waitFor();
    assert.ok(
      Date.now() - start >= 900,
      "Jump link must wait for promotion and pause",
    );
    await page.locator("#pilot-jump").click();
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "saved-test",
    );
    await page.getByRole("tab", { name: /My paths/ }).click();
    await page.getByText("View 1 step").click();
    await check("paths");
    await page.getByText("Create a path").click();
    await page.getByRole("dialog").waitFor();
    await check("builder");
    const second = await page.context().newPage();
    second.setDefaultTimeout(7000);
    second.on("pageerror", (error) => errors.push(error.message));
    await second.goto(origin + "/account");
    await second.getByLabel("Remove Python").waitFor();
    const menu = second.getByRole("button", { name: "Menu", exact: true });
    if (await menu.isVisible()) await menu.click();
    const logout = second.getByRole("button", {
      name: "Sign out",
      exact: true,
    });
    await logout.focus();
    await logout.press("Enter");
    await second.getByText("Sign in with CILogon").waitFor();
    await page.bringToFront();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.locator("[data-session-pending]").waitFor({ state: "detached" });
    await page.goBack();
    await page.getByText("Sign in with CILogon").waitFor();
    assert.equal(await page.getByLabel("Remove Python").count(), 0);
    await second.close();
    assert.deepEqual(errors, []);
    await context.close();
    console.log("Pilot browser smoke passed at", width);
  }
} catch (error) {
  process.exitCode = 1;
  throw error;
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  await app.close();
}
