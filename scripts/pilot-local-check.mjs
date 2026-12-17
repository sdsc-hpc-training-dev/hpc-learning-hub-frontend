// Run after npm run build. No external traffic or persistent browser profile.
/* global document, innerWidth, getComputedStyle */
import console from "node:console";
import process from "node:process";
import { pathFixture, checkPaths } from "./pilot-paths.mjs";
import { bridge } from "./pilot-bridge.mjs";
import { guestFallback } from "./pilot-guest.mjs";
import { returns } from "./pilot-returns.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkCollections, collectionFixture } from "./pilot-collections.mjs";

/** @param {unknown} data */
function parseRequest(data) {
  assert.ok(data && typeof data === "object");
  return data;
}
/** @typedef {import('playwright').Page} Page */
/** @param {Page} page @param {number} step @param {number} expected @param {boolean} reduce */
async function checkTransition(page, step, expected, reduce) {
  const note = page.locator(".pilot-ack[data-step='" + String(step) + "']");
  await note.waitFor();
  const started = Date.now();
  const heading = await note.locator("h2").innerText();
  assert.ok(heading.includes("Taylor") && !heading.includes("Kim"));
  const effect = await note
    .locator("svg")
    .evaluate((svg) => getComputedStyle(svg).animationName);
  const effects = [
    "pilot-breathe",
    "pilot-spark",
    "pilot-slide",
    "pilot-aim",
    "pilot-compute",
    "pilot-book",
  ];
  assert.equal(effect, reduce ? "none" : effects.at(step));
  if (reduce)
    assert.equal(
      await note.evaluate((el) => el.getAnimations({ subtree: true }).length),
      0,
    );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.waitForFunction(
    () => !document.querySelector(".pilot-ack"),
    null,
    { polling: 20 },
  );
  const elapsed = Date.now() - started;
  assert.ok(
    elapsed >= expected - 220 && elapsed <= expected + 800,
    "Step " + String(step) + " elapsed: " + String(elapsed),
  );
  if (step < 5)
    await page.waitForFunction(() =>
      document.activeElement?.matches(".pilot-profile h2"),
    );
  return elapsed;
}
/** @param {Page} page @param {string} origin @param {string} mode */
async function onboarding(page, origin, mode) {
  const reduce = mode === "mixed";
  await page.emulateMedia({
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  await page.goto(origin + "/account");
  const name = page.getByLabel(/Preferred name/);
  const submit = page.locator(".pilot-profile [type=submit]");
  await name.fill("Jo");
  assert.ok(await submit.isDisabled());
  await name.fill("Taylor Kim");
  await submit.press("Enter");
  const times = [await checkTransition(page, 0, 3825, reduce)];
  for (let step = 1; step <= 5; step++) {
    if (step === 2 && reduce) {
      await page
        .getByRole("button", { name: "Back", exact: true })
        .press("Enter");
      const selected = page.locator(".pilot-options input").first();
      assert.ok(await selected.isChecked());
      await submit.press("Enter");
      times.push(await checkTransition(page, 1, 2775, reduce));
    }
    const skip = mode === "skip" || (reduce && step % 2 === 0);
    if (skip)
      await page.getByRole("button", { name: "Skip for now" }).press("Enter");
    else {
      await page.keyboard.press("Tab");
      assert.ok(
        await page.evaluate(() =>
          document.activeElement?.matches(".pilot-options input"),
        ),
      );
      await page.keyboard.press("Space");
      await submit.press("Enter");
    }
    times.push(await checkTransition(page, step, skip ? 2100 : 2775, reduce));
  }
  await page.waitForURL(origin + "/my-learning");
  await page.getByRole("tab", { name: /Bookmarks/ }).waitFor();
  console.log(mode, await page.evaluate(() => innerWidth), times);
}

const guest = process.argv.includes("--guest");
if (guest) {
  assert.equal(process.env.ENABLE_ACCOUNTS, "false");
  assert.match(
    process.env.GATEWAY_URL ?? "",
    /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/,
  );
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
    if (guest) await guestFallback(browser, origin, width);
    const context = await browser.newContext({
      viewport: { width, height: 884 },
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(7000);
    let signed = false;
    /** @type {ReturnType<typeof collectionFixture>|undefined} */
    let collection;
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
    const checkpoints = [
      {
        revision: 0,
        displayName: /** @type {string|null} */ (null),
        email: /** @type {string|null} */ (base.email),
        preferences: {},
      },
    ];
    let onboardingMode = false;
    let complete = false;
    let writes = 0;
    let saved = false;
    const paths = pathFixture();
    let testingPaths = false;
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
      if (collection && endpoint.startsWith("/me/collections/"))
        return collection.reply(route, endpoint);
      if (testingPaths && endpoint.startsWith("/me/learning-paths"))
        return paths.reply(route, endpoint);
      return reply(route, endpoint);
    });
    /** @param {import('playwright').Route} route */
    function captureCheckpoint(route) {
      let email = base.email;
      if (writes === 5) email = "new@example.test";
      if (writes === 6) email = null;
      const data = parseRequest(route.request().postDataJSON());
      assert.ok("revision" in data && data.revision === writes - 1);
      const previous = checkpoints.at(-1);
      assert.ok(previous);
      const answers =
        "preferences" in data ? parseRequest(data.preferences) : {};
      const name =
        "displayName" in data ? data.displayName : previous.displayName;
      assert.equal(name, "Taylor Kim");
      checkpoints.push({
        revision: writes,
        displayName: name,
        email,
        preferences: { ...previous.preferences, ...answers },
      });
    }
    /** @param {import('playwright').Route} route */
    function profileReply(route) {
      if (!onboardingMode) return route.fulfill({ json: base });
      if (route.request().method() === "PATCH") {
        complete = true;
        writes++;
        if (process.argv.includes("--returns")) captureCheckpoint(route);
      }
      return route.fulfill({
        json: {
          ...base,
          displayName: complete ? "Taylor Kim" : null,
          setupComplete: complete,
          preferences: {},
          revision: writes,
        },
      });
    }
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
            id: paths.state.owner,
            username: paths.state.owner,
            role: "learner",
            email: null,
            sessionContext: "5d27b38e-2e93-42ba-9521-c1e4ff2c1dad",
          },
        });
      if (endpoint === "/me/profile") return profileReply(route);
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
    if (process.argv.includes("--paths")) {
      signed = true;
      testingPaths = true;
      await checkPaths(page, origin, paths);
      testingPaths = false;
    }
    const arg = process.argv.indexOf("--collections");
    if (arg > 0) {
      signed = true;
      const root = process.argv.at(arg + 1);
      assert.ok(root);
      const fixture = collectionFixture(root);
      const connected = process.argv.includes("--connected");
      collection = connected ? { ...fixture, reply: bridge(width) } : fixture;
      await checkCollections(page, origin, collection.materials, connected);
      collection = undefined;
    }
    async function reviewQuestions() {
      signed = true;
      onboardingMode = true;
      await page.setViewportSize({ width, height: 620 });
      for (const [mode, count] of Object.entries({
        answers: 6,
        skip: 1,
        mixed: 5,
      })) {
        complete = false;
        writes = 0;
        await onboarding(page, origin, mode);
        assert.equal(writes, count);
      }
      assert.deepEqual(errors, []);
    }
    assert.deepEqual(errors, []);
    if (process.argv.includes("--returns")) {
      signed = true;
      onboardingMode = true;
      await onboarding(page, origin, "answers");
      await returns(
        browser,
        origin,
        width,
        checkpoints,
        process.argv.includes("--connected"),
      );
      assert.deepEqual(errors, []);
    } else if (process.argv.includes("--onboarding")) await reviewQuestions();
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
