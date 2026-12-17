/* global document */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import console from "node:console";

/** @typedef {import("playwright").Page} Page */
/** @typedef {{id:string,title:string,description:string,type:string}} Material */
/** @param {unknown} data @returns {unknown} */
function value(data) {
  return data;
}
/** @param {string} root */
function catalog(root) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local archived catalog provided by the reviewer
  const source = readFileSync(
    join(root, "canonical", "entities.jsonl"),
    "utf8",
  );
  const materials = source
    .trim()
    .split("\n")
    .map((line) => /** @type {Material} */ (value(JSON.parse(line))))
    .filter((row) => row.type === "Material")
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title, "en") || a.id.localeCompare(b.id, "en"),
    );
  return materials;
}
/** @param {string} root */
export function collectionFixture(root) {
  const materials = catalog(root);
  const paths = Array.from({ length: 12 }, (_, i) => ({
    id: "path-" + String(i),
    title: "Public path " + String(i),
    description: "Getting started with HPC",
  }));
  assert.ok(materials.length > 11);
  /** @type {string[]} */
  const material = [];
  /** @type {string[]} */
  const publicPath = [];
  let revision = 0;
  /** @param {import("playwright").Route} route @param {string} endpoint */
  async function reply(route, endpoint) {
    const req = route.request();
    const body =
      /** @type {{kind:string,view:string,terms?:string,includeSaved?:boolean,revision:number,saved:boolean,page:number}} */ (
        value(req.postDataJSON())
      );
    if (req.method() === "PUT") {
      assert.equal(body.revision, revision);
      const ids = endpoint.includes("/material/") ? material : publicPath;
      const id = endpoint.split("/").at(-1);
      assert.ok(id);
      if (body.saved) ids.unshift(id);
      else ids.splice(ids.indexOf(id), 1);
      revision++;
      return route.fulfill({ json: { revision } });
    }
    return route.fulfill({ json: collectionPage(body) });
  }
  /** @param {{kind:string,view:string,terms?:string,includeSaved?:boolean,page:number}} body */
  function collectionPage(body) {
    const isPath = body.kind === "publicPath";
    const ids = isPath ? publicPath : material;
    const rows = isPath ? paths : materials;
    const saved = body.view === "saved";
    const terms = (body.terms ?? "").toLowerCase().split(/\s+/);
    const matches = rows.filter((row) =>
      saved
        ? ids.includes(row.id)
        : (body.includeSaved === true || !ids.includes(row.id)) &&
          terms.every((t) => row.title.toLowerCase().includes(t)),
    );
    if (saved) matches.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    return {
      ...windowOf(matches, ids, body.page, isPath && !saved ? 3 : 6),
      revision,
      snapshot: "fixture",
      counts: {
        material: material.length,
        publicPath: publicPath.length,
        personal: 1,
      },
    };
  }
  return { materials, reply };
}

/** @param {Page} page @param {string} kind */
async function checkMove(page, kind) {
  const cards = page.locator("[data-discover]");
  const slot = cards.nth(1);
  await slot.waitFor();
  const id = await slot.getAttribute("data-discover");
  const neighbor = await cards.nth(2).getAttribute("data-discover");
  assert.ok(id);
  await slot.evaluate((el) => {
    el.scrollIntoView({ block: "center", behavior: "instant" });
  });
  const button = slot.locator("button");
  await button.focus();
  const before = await slot.boundingBox();
  const start = Date.now();
  await button.press("Enter");
  const link = page.locator("#pilot-jump");
  await link.waitFor();
  assert.equal(await link.getAttribute("href"), "#saved-" + id);
  assert.ok(Date.now() - start >= 900);
  const after = await slot.boundingBox();
  assert.ok(before && after);
  assert.equal(await slot.getAttribute("data-discover"), neighbor);
  const drift = Math.max(
    Math.abs(before.y - after.y),
    Math.abs(before.x - after.x),
  );
  console.log("Resting slot offset", kind, drift);
  assert.ok(drift <= 1);
  assert.ok(
    await slot
      .locator("button")
      .evaluate((el) => el === document.activeElement),
  );
  await link.focus();
  await page.waitForTimeout(2600);
  assert.ok(await link.isVisible());
  await link.press("Enter");
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    "saved-" + id,
  );
}

/** @param {Page} page @param {string} origin @param {Material[]} materials */
export async function checkCollections(
  page,
  origin,
  materials,
  connected = false,
) {
  await page.goto(origin + "/my-learning");
  await checkMove(page, "material");
  await countBoundaries(page, "material");
  await page.locator("#tab-publicPath").click();
  await checkMove(page, "public path");
  await countBoundaries(page, "publicPath");
  await page.locator("#tab-material").click();
  await page.getByLabel("Include bookmarked materials").check();
  const ids = materials.map((row) => row.id);
  const pager = page.getByRole("navigation", { name: "Discovery" });
  const cards = page.locator("[data-discover]");
  for (let start = 0; start < ids.length; start += 6) {
    if (start) await pager.getByRole("button", { name: "Next" }).click();
    const expected = ids.slice(start, start + 6);
    await pager
      .getByText(
        String(start + 1) +
          "–" +
          String(start + expected.length) +
          " of " +
          String(ids.length),
        { exact: true },
      )
      .waitFor();
    assert.deepEqual(
      await cards.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-discover")),
      ),
      expected,
    );
  }
  assert.ok(await pager.getByText("Next").isDisabled());
  console.log("Full discovery traversal", ids.length);
  if (connected) await connectedChecks(page, ids);

  await page.getByLabel("Include bookmarked materials").uncheck();
  await pager
    .getByText("1–6 of " + String(ids.length - (connected ? 12 : 11)), {
      exact: true,
    })
    .waitFor();
  await page.getByLabel("Include bookmarked materials").check();
  await pager
    .getByText("1–6 of " + String(ids.length), { exact: true })
    .waitFor();
  const search = page.getByRole("searchbox", {
    name: "Search the Training Library",
  });
  await search.fill("unmatchedexampleword");
  await page.getByText("No matching materials.").waitFor();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await pager
    .getByText("1–6 of " + String(ids.length), { exact: true })
    .waitFor();
}
/** @param {{id:string,title:string,description:string}[]} matches @param {string[]} ids @param {number} requested @param {number} size */
function windowOf(matches, ids, requested, size) {
  const total = matches.length;
  const page = Math.min(requested, Math.max(1, Math.ceil(total / size)));
  const offset = (page - 1) * size;
  const items = matches
    .slice(offset, offset + size)
    .map((row) => ({ ...row, saved: ids.includes(row.id), available: true }));
  return {
    page,
    items,
    total,
    range: [total ? offset + 1 : 0, offset + items.length],
  };
}

/** @param {Page} page @param {string} kind */
async function countBoundaries(page, kind) {
  const tab = page.locator("#tab-" + kind + " span");
  const cards = page.locator("[data-discover]");
  const saved = page.locator("article[id^='saved-']");
  const expected = await saved.evaluateAll((nodes) =>
    nodes.map((node) => node.id),
  );
  assert.equal(expected.length, 1);
  for (let count = 2; count <= 11; count++) {
    const first = cards.first();
    const id = await first.getAttribute("data-discover");
    assert.ok(id);
    await first.locator("button").press("Enter");
    expected.unshift("saved-" + id);
    await page.locator("#saved-" + id).waitFor();
    assert.equal(await tab.innerText(), count >= 10 ? "10+" : String(count));
    assert.deepEqual(
      await saved.evaluateAll((nodes) => nodes.map((node) => node.id)),
      expected.slice(0, 6),
    );
  }
  const pager = page.getByRole("navigation", { name: "Saved" });
  await pager.getByRole("button", { name: "Next" }).click();
  await pager.getByText("7–11 of 11").waitFor();
  assert.deepEqual(
    await saved.evaluateAll((nodes) => nodes.map((node) => node.id)),
    expected.slice(6),
  );
  assert.ok(await pager.getByRole("button", { name: "Next" }).isDisabled());
  await pager.getByRole("button", { name: "Previous" }).click();
  await pager.getByText("1–6 of 11").waitFor();
}

/** @param {Page} page @param {string[]} ids */
async function connectedChecks(page, ids) {
  const last = ids.at(-1);
  assert.ok(last);
  const discovery = page.locator("[data-discover]");
  const card = discovery.last();
  assert.equal(await card.getAttribute("data-discover"), last);
  await card.locator("button").press("Enter");
  await page.locator("#saved-" + last).waitFor();
  assert.equal(await discovery.last().getAttribute("data-discover"), last);
  const search = page.getByRole("searchbox", {
    name: "Search the Training Library",
  });
  // In the pinned December fixture Apptainer is tool evidence, not title text.
  const target = page.locator('[data-discover="20000005"]');
  await search.fill("aPPtainer comet visualization python");
  await target.waitFor();
  const first = await discovery.allTextContents();
  await search.fill("nomatchfixture");
  await page.getByText("No matching materials.").waitFor();
  await search.fill("python visualization Comet Apptainer");
  await target.waitFor();
  assert.deepEqual(await discovery.allTextContents(), first);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Discovery" })
    .getByText("1–6 of " + String(ids.length), { exact: true })
    .waitFor();
}
