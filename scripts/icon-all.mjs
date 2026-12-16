// Offline ICON-ALL regression. This fixture is never a promotion attestation.
/* global getComputedStyle */
import assert from "node:assert/strict";
import console from "node:console";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import process from "node:process";
import { chromium } from "playwright";
import next from "next";

const [, , root, inventory] = process.argv;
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
const { snapshot, expected } =
  /** @type {{snapshot:string,expected:Expected[]}} */ (
    parse(readFixture(inventory))
  );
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
    await page.reload();
    await svg.waitFor();
    verify(await inspect(page));
  }
}
/** @param {import('playwright').Browser} browser @param {string} origin @param {number} width */
async function traverse(browser, origin, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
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
        materials.slice((n - 1) * size, n * size).map((m) => m.id),
      );
      seen.push(...rows.map((r) => r.id));
      if (n === 1) await negativeChecks(page);
    }
    assert.equal(new Set(seen).size, total);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        snapshot,
        width,
        totalPages,
        checked: seen.length,
        negativeChecks: 3,
        mode: "offline",
      }),
    );
  } finally {
    await page.close();
  }
}

process.env.ENABLE_ACCOUNTS = "false";
process.env.GATEWAY_URL = await start(gateway);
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
    for (const width of [390, 1440]) await traverse(browser, origin, width);
  } finally {
    await browser.close();
  }
} catch (error) {
  process.exitCode = 1;
  console.error(error);
} finally {
  for (const instance of [server, gateway]) {
    instance.closeAllConnections();
    instance.close();
  }
  await app.close();
}
