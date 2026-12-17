/* global window, PageTransitionEvent */
import { checkpoint } from "./pilot-bridge.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import console from "node:console";

/** @typedef {import("playwright").Page} Page */
/** @typedef {import("playwright").Browser} Browser */
/** @typedef {{displayName:string|null, email:string|null, revision:number, preferences:Record<string,string[]>, persisted?:object}} Snapshot */

/** @param {Page} page */
async function logout(page) {
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) await menu.click();
  const button = page.getByRole("button", { name: "Sign out", exact: true });
  await button.press("Enter");
  await page.getByText(/Sign-out could not be completed/).waitFor();
  assert.equal(await page.getByText("Sign in with CILogon").count(), 0);
  await button.press("Enter");
  await page.getByText("Sign in with CILogon").waitFor();
  await page.reload();
  await page.getByText("Sign in with CILogon").waitFor();
}

/** @param {Snapshot} state */
function restoredProfile(state) {
  return {
    ...state,
    setupComplete: Boolean(state.displayName),
    preferencesAvailable: true,
    vocabularyVersion: "pilot-1",
    additionalEmail: null,
    previousName: state.displayName ? undefined : "Legacy-Name",
    previousChoices: [{ group: "topics", values: ["legacy-topic"] }],
  };
}
/** @param {Snapshot} state */
function scenario(state) {
  const profile = state.persisted ?? restoredProfile(state);
  const session = {
    now: 0,
    limit: Infinity,
    attempts: 0,
    passive: 0,
    unexpected: 0,
    reads: 0,
  };
  /** @param {import("playwright").Route} route @param {string} path */
  async function reply(route, path) {
    const req = route.request();
    if (path === "/me") {
      assert.equal(req.headers()["x-learning-hub-activity"], undefined);
      session.passive++;
    }
    if (session.now >= session.limit)
      return route.fulfill({ status: 401, json: {} });
    if (path === "/me") {
      return route.fulfill({
        json: {
          sessionContext: "883698a7-8900-47df-bb57-e327fa1d5632",
          id: "fiction",
          username: "fiction",
          role: "learner",
          email: null,
        },
      });
    }
    if (path === "/auth/logout") {
      assert.equal(req.method(), "POST");
      if (!session.attempts++) return route.fulfill({ status: 503, json: {} });
      session.limit = 0;
      return route.fulfill({ status: 204 });
    }
    if (path === "/me/profile") {
      assert.equal(req.method(), "GET");
      return route.fulfill({ json: profile });
    }
    session.reads++;
    if (path === "/me/collections/query")
      return route.fulfill({
        json: {
          items: [],
          total: 0,
          page: 1,
          range: [0, 0],
          revision: 1,
          snapshot: "isolated",
          counts: { material: 0, publicPath: 0, personal: 0 },
        },
      });
    assert.ok(["/me/bookmarks", "/me/learning-paths"].includes(path));
    return route.fulfill({ json: [] });
  }
  return { session, reply };
}

/** @param {Browser} browser @param {string} origin @param {number} width @param {Snapshot} state */
async function open(browser, origin, width, state) {
  const context = await browser.newContext({
    viewport: { width, height: 884 },
  });
  context.setDefaultTimeout(7000);
  const { session, reply } = scenario(state);
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin !== origin ||
      /analytics|tracking|telemetry|umami|hubmetrics/i.test(url.pathname) ||
      (route.request().method() !== "GET" &&
        !url.pathname.startsWith("/api/v1/"))
    ) {
      session.unexpected++;
      return route.abort();
    }
    if (url.pathname === "/api/account-config")
      return route.fulfill({ json: { enabled: true } });
    if (url.pathname.startsWith("/api/v1/"))
      return reply(route, url.pathname.slice(7));
    return route.continue();
  });
  return { context, session };
}

/** @param {Browser} browser @param {string} origin @param {number} width @param {Snapshot} state */
async function resume(browser, origin, width, state) {
  const { context, session } = await open(browser, origin, width, state);
  try {
    const page = await context.newPage();
    await page.goto(origin + "/my-learning");
    if (!state.displayName) {
      await page.getByText("Legacy-Name").waitFor();
      await page.getByText(/legacy-topic/).waitFor();
      const name = page.getByLabel(/Preferred name/);
      assert.equal(await name.inputValue(), "");
      assert.equal(session.reads, 0);
      await name.fill("Draft Name");
      await logout(page);
      assert.equal(await name.count(), 0);
      return;
    }
    await page.getByRole("tab", { name: /Bookmarks/ }).waitFor();
    assert.equal(await page.getByLabel(/Preferred name/).count(), 0);
    if (state.revision === 1) await logout(page);
    else {
      await page.goto(origin + "/account");
      const name = page.getByLabel(/Preferred name/);
      await name.waitFor();
      assert.equal(await name.inputValue(), state.displayName);
      const email = page.getByLabel("UC San Diego email");
      assert.equal(await email.inputValue(), state.email ?? "");
      assert.ok(await email.evaluate((el) => el.hasAttribute("readonly")));
      await page.getByText(/Neither address replaces CILogon/).waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Continue" }).count(),
        0,
      );
      assert.equal(
        await page.locator(".pilot-chip").count(),
        state.revision - 1,
      );
      if (state.revision === 6) await logout(page);
    }
  } finally {
    await context.close();
    assert.equal(
      session.unexpected,
      0,
      "Private visit attempted an unexpected request",
    );
  }
}

/** @param {Page} page */
async function restore(page) {
  await page.bringToFront();
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
}
/** @param {Browser} browser @param {string} origin @param {number} width @param {Snapshot} state @param {number} hours */
async function boundary(browser, origin, width, state, hours) {
  const { context, session } = await open(browser, origin, width, state);
  try {
    const tabs = [await context.newPage(), await context.newPage()];
    const limit = hours * 3600000;
    session.limit = limit;
    for (const tab of tabs) {
      await tab.bringToFront();
      await tab.goto(origin + "/account");
      await tab.getByLabel(/Preferred name/).fill("Draft Name");
    }
    for (const tab of tabs) {
      session.now = limit - 1;
      const before = session.passive;
      await restore(tab);
      await tab
        .locator("[data-session-pending]")
        .waitFor({ state: "detached" });
      assert.ok(session.passive > before);
      assert.equal(
        await tab.getByLabel(/Preferred name/).inputValue(),
        "Draft Name",
      );
    }
    session.now = limit;
    for (const tab of tabs) {
      await restore(tab);
      await tab.getByText("Sign in with CILogon").waitFor();
      assert.equal(await tab.getByLabel(/Preferred name/).count(), 0);
      session.now = limit + 1;
      await tab.reload();
      await tab.getByText("Sign in with CILogon").waitFor();
    }
  } finally {
    await context.close();
    assert.equal(
      session.unexpected,
      0,
      "Private visit attempted an unexpected request",
    );
  }
}

/** @param {Browser} browser @param {string} origin @param {number} width @param {Snapshot[]} checkpoints @param {boolean} [connected] */
export async function returns(
  browser,
  origin,
  width,
  checkpoints,
  connected = false,
) {
  assert.equal(checkpoints.length, 7);
  for (const [index, state] of checkpoints.entries()) {
    assert.equal(state.revision, index);
    assert.equal(Object.keys(state.preferences).length, Math.max(0, index - 1));
    const restarted = await chromium.launch({ channel: "chrome" });
    try {
      if (connected) {
        const persisted = await checkpoint(width, index, state.preferences);
        assert.ok(
          "displayName" in persisted &&
            "email" in persisted &&
            "setupComplete" in persisted,
        );
        assert.equal(persisted.displayName, state.displayName);
        assert.equal(persisted.setupComplete, index > 0);
        assert.equal(persisted.email, state.email);
        assert.ok("preferences" in persisted);
        assert.deepEqual(
          persisted.preferences,
          index < 2 ? { topics: [] } : state.preferences,
        );
        await resume(restarted, origin, width, { ...state, persisted });
      } else await resume(restarted, origin, width, state);
    } finally {
      await restarted.close();
    }
  }
  for (const hours of [2, 24])
    await boundary(browser, origin, width, checkpoints[6], hours);
  console.log(
    "Fresh Chrome processes: 7 checkpoints, 3 logout retries and 2 simulated session limits",
    width,
  );
}
