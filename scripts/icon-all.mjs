// Offline regression or isolated ICON-ALL evidence. Approval is always external.
/* global getComputedStyle, fetch */
import assert from "node:assert/strict";
import console from "node:console";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import process from "node:process";
import { chromium } from "playwright";
import next from "next";

const [, , root, inventory] = process.argv;
const candidate = process.argv.at(4);
const output = process.argv.at(5);
assert.ok(process.argv.length === 4 || process.argv.length === 6);
if (candidate !== undefined) {
  assert.match(candidate, /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/);
  assert.ok(output);
}
assert.ok(
  root && inventory,
  "Pass the offline snapshot folder and expected topic inventory",
);
/** @param {string} file */
function readFixture(file) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local CLI input only, not exposed through the test server.
  return readFileSync(file, "utf8");
}
/** @param {string} text @returns {unknown} */
function parse(text) {
  return JSON.parse(text);
}
/** @typedef {{ id: string, iconKey: keyof typeof drawings, topic: string }} Expected */
/** @typedef {[string, string]} Pair */
const source =
  /** @type {{snapshot:string, expected:Expected[], stored: Pair[], repeat: Pair[], version:number, archiveSha256:string, synthetic:boolean}} */ (
    parse(readFixture(inventory))
  );
const { snapshot, expected } = source;
assert.ok(
  typeof snapshot === "string" &&
    snapshot.length > 0 &&
    Array.isArray(expected),
);
const manifest = /** @type {{snapshot_id:string}} */ (
  parse(readFixture(join(root, "snapshot.json")))
);
assert.equal(manifest.snapshot_id, snapshot);
const expectedById = new Map(expected.map((row) => [row.id, row]));
const materials = readFixture(join(root, "canonical", "entities.jsonl"))
  .trim()
  .split("\n")
  .map(
    (line) =>
      /** @type {{id:string,type:string,title:string,description:string}} */ (
        parse(line)
      ),
  )
  .filter((row) => row.type === "Material")
  .map(({ id, title, description }) => ({
    id,
    title,
    description,
    iconKey: expectedById.get(id)?.iconKey,
    eventEditions: [],
    topics: [],
    tools: [],
    instructors: [],
    systems: [],
    resources: [],
  }));
assert.ok(materials.length > 0);
assert.equal(expectedById.size, expected.length);
assert.equal(materials.length, expected.length);
assert.deepEqual(
  new Set(materials.map((row) => row.id)),
  new Set(expectedById.keys()),
);
const drawings = {
  notebooks: "laptop",
  batch: "square-terminal",
  containers: "layers",
  visualization: "chart-no-axes-combined",
  gpu: "cpu",
  python: "code-xml",
  linux: "square-terminal",
  parallel: "network",
  performance: "gauge",
  ai: "brain-circuit",
  biology: "dna",
  security: "shield-check",
  data: "database",
  workflow: "git-fork",
  cloud: "cloud",
  programming: "code-xml",
  opportunities: "briefcase-business",
  education: "graduation-cap",
  events: "calendar-days",
  basics: "server",
  general: "book-open",
};
const size = 10;
const total = materials.length;
const totalPages = Math.ceil(total / size);
/** @type {Pair[]} */
const apiRows = [];
async function inspectGateway() {
  assert.match(source.archiveSha256, /^[0-9a-f]{64}$/);
  assert.equal(typeof source.synthetic, "boolean");
  const pairs = expected.map(({ id, iconKey }) => [id, iconKey]);
  assert.deepEqual(source.stored, pairs);
  assert.deepEqual(source.repeat, pairs);
  for (let page = 1; page <= totalPages; page++) {
    const url = new URL("/api/v1/materials", candidate);
    url.search = new URLSearchParams({
      page: String(page),
      sort: "recommended",
      pageSize: String(size),
    }).toString();
    const result = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(result.status, 200);
    const body =
      /** @type {{items:Expected[], page:number, total:number, totalPages:number, pageSize:number}} */ (
        parse(await result.text())
      );
    assert.deepEqual(
      [body.page, body.pageSize, body.total, body.totalPages],
      [page, size, total, totalPages],
    );
    assert.equal(body.items.length, Math.min(size, total - apiRows.length));
    for (const { id, iconKey } of body.items) {
      assert.ok(
        typeof iconKey === "string" &&
          expectedById.get(id)?.iconKey === iconKey,
      );
      apiRows.push([id, iconKey]);
    }
  }
  assert.equal(new Set(apiRows.map(([id]) => id)).size, total);
}
const gateway = createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://127.0.0.1");
  const page = Number(searchParams.get("page"));
  const items = materials.slice((page - 1) * size, page * size);
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify(
      pathname === "/api/v1/materials"
        ? { items, page, pageSize: size, total, totalPages }
        : [],
    ),
  );
});
/** @param {import('node:http').Server} server */
async function start(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + String(server.address().port);
}
/** @param {import('playwright').Page} page */
async function inspect(page) {
  return page
    .locator(".catalog-results:visible article.material-card")
    .evaluateAll((cards) =>
      cards.map((card) => {
        const label = card.querySelector("[data-topic]");
        const svg = label?.querySelector("svg");
        /** @param {Element} element */
        const visible = (element) =>
          element.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }) &&
          element.getBoundingClientRect().width > 0 &&
          element.getBoundingClientRect().height > 0;
        const check = () => {
          if (!svg || !label) return false;
          return [
            card.querySelectorAll("[data-topic]").length === 1,
            label.querySelectorAll("svg").length === 1,
            !label.hasAttribute("data-review"),
            visible(svg),
            visible(label),
            getComputedStyle(label).fontSize !== "0px",
            svg.getAttribute("aria-hidden") === "true",
            svg.getBBox().width > 0,
            svg.getBBox().height > 0,
          ].every(Boolean);
        };
        const id = decodeURIComponent(
          new URL(
            card.querySelector("h2 a, h3 a").getAttribute("href"),
            "http://127.0.0.1",
          ).pathname.slice("/materials/".length),
        );
        return {
          id,
          key: label?.getAttribute("data-topic"),
          name: label?.textContent.trim(),
          classes: Array.from(svg?.classList ?? []),
          valid: check(),
        };
      }),
    );
}
/** @param {Awaited<ReturnType<typeof inspect>>} rows */
function verify(rows) {
  for (const row of rows) {
    const match = expectedById.get(row.id);
    assert.ok(
      row.valid &&
        match &&
        row.key === match.iconKey &&
        row.name === match.topic &&
        row.classes.includes("lucide-" + drawings[match.iconKey]),
      "Icon mismatch: " + JSON.stringify(row),
    );
  }
}
/** @param {import('playwright').Page} page */
async function negativeChecks(page) {
  const detected = [];
  const svg = page
    .locator(".catalog-results:visible article.material-card [data-topic] svg")
    .first();
  for (const mode of ["hidden", "wrong", "missing"]) {
    await svg.evaluate((drawing, mode) => {
      if (mode === "hidden") drawing.style.display = "none";
      if (mode === "wrong") drawing.setAttribute("class", "lucide-star");
      if (mode === "missing") drawing.remove();
    }, mode);
    const rows = await inspect(page);
    assert.throws(() => {
      verify(rows);
    }, /Icon mismatch/);
    detected.push(mode);
    await page.reload();
    await svg.waitFor();
    verify(await inspect(page));
  }
  return detected.sort((a, b) => a.localeCompare(b, "en"));
}
/** @param {import('playwright').Browser} browser @param {string} origin @param {number} width */
async function traverse(browser, origin, width) {
  let detected = [];
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  /** @type {Pair[]} */
  const seen = [];
  try {
    for (let n = 1; n <= totalPages; n++) {
      await page.goto(origin + "/materials?page=" + String(n), {
        waitUntil: "load",
      });
      await page
        .getByRole("navigation", { name: "Training material pages" })
        .getByText("Page " + String(n) + " of " + String(totalPages), {
          exact: true,
        })
        .waitFor({ timeout: 5000 });
      const rows = await inspect(page);
      verify(rows);
      assert.deepEqual(
        rows.map((r) => r.id),
        candidate
          ? apiRows.slice((n - 1) * size, n * size).map(([id]) => id)
          : materials.slice((n - 1) * size, n * size).map((m) => m.id),
      );
      for (const row of rows) seen.push([row.id, String(row.key)]);
      if (n === 1) detected = await negativeChecks(page);
    }
    assert.equal(new Set(seen.map(([id]) => id)).size, total);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        snapshot,
        width,
        totalPages,
        checked: seen.length,
        negativeChecks: 3,
        mode: candidate ? "isolated-candidate" : "offline",
      }),
    );
    return { seen, detected };
  } finally {
    await page.close();
  }
}

process.env.ENABLE_ACCOUNTS = "false";
if (candidate) await inspectGateway();
process.env.GATEWAY_URL = candidate ?? (await start(gateway));
const app = next({ dev: false, hostname: "127.0.0.1" });
const handler = app.getRequestHandler();
const server = createServer((request, response) => {
  void handler(request, response);
});
try {
  await app.prepare();
  const origin = await start(server);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const views = {
      390: await traverse(browser, origin, 390),
      1440: await traverse(browser, origin, 1440),
    };
    if (candidate && output) {
      const proof = {
        schema: "icon-all-v2",
        mode: "isolated-candidate",
        snapshot,
        archiveSha256: source.archiveSha256,
        classificationVersion: source.version,
        synthetic: source.synthetic,
        expected: expected.map(({ id, iconKey }) => [id, iconKey]),
        stored: source.stored,
        repeat: source.repeat,
        gateway: apiRows,
        views: { 390: views[390].seen, 1440: views[1440].seen },
        defects: [],
        detected: { 390: views[390].detected, 1440: views[1440].detected },
      };
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Exclusive output file from local CLI, never an HTTP path.
      writeFileSync(output, JSON.stringify(proof), { flag: "wx" });
    }
  } finally {
    await browser.close();
  }
} catch (error) {
  process.exitCode = 1;
  console.error(error);
} finally {
  for (const instance of [server, gateway]) {
    if (!instance.listening) continue;
    instance.closeAllConnections();
    instance.close();
  }
  await app.close();
}
