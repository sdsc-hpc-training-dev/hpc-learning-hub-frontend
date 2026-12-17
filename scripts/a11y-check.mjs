/* eslint-disable no-undef, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/restrict-template-expressions, @typescript-eslint/restrict-plus-operands, @typescript-eslint/no-unsafe-unary-minus, @typescript-eslint/use-unknown-in-catch-callback-variable, sonarjs/cognitive-complexity, max-lines-per-function, max-depth, complexity, security/detect-object-injection, security/detect-non-literal-fs-filename */

import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import net from "node:net";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { scanInteractions } from "./a11y-interactions.mjs";
import { startFixtureGateway } from "./a11y-fixtures.mjs";
import { checkPageStructure } from "./a11y-page-checks.mjs";
import { routeReportFilename } from "./a11y-artifacts.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const reportDir = path.join(repoRoot, "a11y-artifacts");
// Optional WCAG AAA contrast checks, in addition to the default axe rules.
const enhancedContrast = process.env.A11Y_ENHANCED_CONTRAST === "1";
const enhancedTargets = process.env.A11Y_ENHANCED_TARGETS === "1";
async function discoverPages(directory, segments = []) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const pages = [];
  if (
    entries.some(
      (entry) => entry.isFile() && /^page\.(tsx|ts|jsx|js)$/.test(entry.name),
    )
  ) {
    pages.push(`/${segments.join("/")}`);
  }
  for (const entry of entries) {
    if (
      !entry.isDirectory() ||
      entry.name.startsWith("_") ||
      entry.name.startsWith("@")
    )
      continue;
    const nextSegments = entry.name.startsWith("(")
      ? segments
      : [...segments, entry.name];
    pages.push(
      ...(await discoverPages(path.join(directory, entry.name), nextSegments)),
    );
  }
  return pages;
}

function pagePattern(route) {
  const segments = route.split("/").filter(Boolean);
  return {
    test(pathname) {
      if (!pathname.startsWith("/")) return false;
      const parts = pathname.replace(/\/$/, "").slice(1).split("/");
      if (pathname === "/") parts.length = 0;
      for (const [index, segment] of segments.entries()) {
        // Next.js catch-all segments consume the remainder of the path.
        if (segment.startsWith("[[...")) return true;
        if (segment.startsWith("[...")) {
          return parts.length > index && parts.slice(index).every(Boolean);
        }
        const part = parts[index];
        if (!part || (!segment.startsWith("[") && segment !== part)) {
          return false;
        }
      }
      return parts.length === segments.length;
    },
  };
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

async function analyzePage(page) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.waitForLoadState("load", { timeout: 60000 });
      await page.waitForFunction(
        () =>
          document.title.trim() &&
          document.querySelector("main") &&
          !document.querySelector("main [aria-busy='true']"),
      );
      await page.evaluate(() => document.fonts.ready);
      const builder = new AxeBuilder({ page });
      if (enhancedContrast) {
        builder.options({ rules: { "color-contrast-enhanced": { enabled: true } } });
      }
      const results = await builder.analyze();
      results.violations.push(...await checkPageStructure(page, enhancedTargets));
      return results;
    } catch (error) {
      const navigationError =
        /Execution context was destroyed|Frame was detached/i.test(
          error.message,
        );
      if (!navigationError || attempt === 2) throw error;
    }
  }
}

async function isServerReachable(url) {
  try {
    const response = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    return response.ok || response.status < 500;
  } catch {
    return false;
  }
}

async function waitForServer(processRef, timeoutMs = 120000) {
  const start = Date.now();

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Next.js dev server did not start in time."));
    }, timeoutMs);

    const onData = (chunk) => {
      const output = chunk.toString();
      if (/ready|started server|Local:|compiled successfully/i.test(output)) {
        clearTimeout(timer);
        processRef.stdout.off("data", onData);
        processRef.stderr.off("data", onData);
        resolve();
      }
    };

    processRef.stdout.on("data", onData);
    processRef.stderr.on("data", onData);

    processRef.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Next.js dev server exited early with code ${code}.`));
    });

    if (Date.now() - start > timeoutMs) {
      clearTimeout(timer);
      reject(new Error("Timed out waiting for dev server."));
    }
  });
}

async function main() {
  const pages = await discoverPages(path.join(repoRoot, "app"));
  const patterns = pages.map(pagePattern);
  const routes = [
    ...new Set(pages.filter((route) => !route.includes("["))),
  ].sort((a, b) => a.localeCompare(b));
  const queued = new Set(routes);
  await fs.mkdir(reportDir, { recursive: true });

  const existingBaseUrl = process.env.A11Y_BASE_URL;
  if (existingBaseUrl && !(await isServerReachable(existingBaseUrl))) {
    throw new Error(`Accessibility server is unreachable: ${existingBaseUrl}`);
  }
  const baseUrl = existingBaseUrl ?? `http://127.0.0.1:${await getFreePort()}`;

  const summary = {
    generatedAt: new Date().toISOString(),
    enhancedContrast,
    enhancedTargets,
    routes: [],
    totals: {
      pagesScanned: 0,
      violations: 0,
    },
  };

  let serverProcess;
  let fixtureGateway;

  try {
    if (!existingBaseUrl) {
      if (!process.env.GATEWAY_URL && !process.env.NEXT_PUBLIC_GATEWAY_URL) {
        fixtureGateway = await startFixtureGateway();
        routes.push(
          "/materials?topic=GPU+Programming",
          "/materials?tool=Slurm",
          "/programs?program=a11y-program",
          "/programs/materials?program=a11y-program&page=1",
        );
        console.log("Accessibility scan uses the local fixture gateway.");
      }
      serverProcess = spawn(
        process.execPath,
        [
          "node_modules/next/dist/bin/next",
          "dev",
          "--hostname",
          "127.0.0.1",
          "--port",
          String(baseUrl.split(":").pop()),
        ],
        {
          cwd: repoRoot,
          env: {
            ...process.env,
            NEXT_TELEMETRY_DISABLED: "1",
            ...(fixtureGateway ? { GATEWAY_URL: fixtureGateway.url } : {}),
          },
          stdio: ["ignore", "pipe", "pipe"],
          detached: process.platform !== "win32",
        },
      );

      await waitForServer(serverProcess);
    }

    if (fixtureGateway) {
      for (const route of ["/materials/missing", "/learning-paths/missing"]) {
        const response = await fetch(new URL(route, baseUrl), { redirect: "manual" });
        await response.text();
        if (response.status !== 404) {
          throw new Error(`Expected HTTP 404 for ${route}, got ${response.status}`);
        }
      }
    }

    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    for (const route of routes) {
      const fullUrl = `${baseUrl}${route}`;
      const resultPath = path.join(reportDir, routeReportFilename(route));

      const response = await page.goto(fullUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForLoadState("load", { timeout: 60000 });
      if (!response?.ok()) {
        throw new Error(
          `Cannot scan ${route}: HTTP ${response?.status() ?? "unknown"}`,
        );
      }
      const results = await analyzePage(page);
      // Follow linked page paths, including concrete IDs for dynamic routes.
      // Ignore query/hash variants and endpoints that are not app pages.
      const links = await page
        .locator("a[href], area[href]")
        .evaluateAll((elements) => elements.map((element) => element.href));
      for (const href of links) {
        const linked = new URL(href, fullUrl);
        const linkedRoute = linked.pathname.replace(/\/$/, "") || "/";
        if (
          linked.origin === new URL(baseUrl).origin &&
          patterns.some((pattern) => pattern.test(linkedRoute)) &&
          !queued.has(linkedRoute)
        ) {
          queued.add(linkedRoute);
          routes.push(linkedRoute);
        }
      }
      const states = [];
      await scanInteractions(page, fullUrl, async (state) => {
        const stateResults = await analyzePage(page);
        states.push({ state, ...stateResults });
      });
      const uniqueViolations = new Map();
      for (const result of [results, ...states]) {
        for (const violation of result.violations) {
          const existing = uniqueViolations.get(violation.id);
          if (!existing) {
            uniqueViolations.set(violation.id, {
              ...violation,
              nodes: [...violation.nodes],
            });
          } else {
            for (const node of violation.nodes) {
              if (
                !existing.nodes.some(
                  (item) =>
                    JSON.stringify(item.target) === JSON.stringify(node.target),
                )
              ) {
                existing.nodes.push(node);
              }
            }
          }
        }
      }
      const violations = [...uniqueViolations.values()].map((violation) => ({
        id: violation.id,
        impact: violation.impact ?? "moderate",
        help: violation.help,
        nodes: violation.nodes.length,
      }));

      const routeSummary = {
        route,
        reportFile: path.basename(resultPath),
        url: fullUrl,
        violationCount: violations.length,
        violations,
        statesScanned: states.map(({ state }) => state),
      };

      summary.routes.push(routeSummary);
      summary.totals.pagesScanned += 1;
      summary.totals.violations += violations.length;

      await fs.writeFile(
        resultPath,
        JSON.stringify({ ...results, states }, null, 2),
      );
      console.log(`${route}: ${violations.length} accessibility issue(s)`);
    }

    const severityCounts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    for (const route of summary.routes) {
      for (const violation of route.violations) {
        const impact = (violation.impact ?? "moderate").toLowerCase();
        if (
          impact === "critical" ||
          impact === "serious" ||
          impact === "moderate" ||
          impact === "minor"
        ) {
          severityCounts[impact] += 1;
        }
      }
    }

    console.log("\nSummary:");
    for (const route of summary.routes) {
      const count = route.violationCount;
      console.log(
        `- ${route.route}: ${count} ${count === 1 ? "issue" : "issues"}`,
      );
    }
    console.log(
      `\nTotal: ${summary.totals.violations} accessibility violations across ${summary.totals.pagesScanned} pages`,
    );
    console.log(
      `Critical: ${severityCounts.critical} | Serious: ${severityCounts.serious} | Moderate: ${severityCounts.moderate} | Minor: ${severityCounts.minor}`,
    );

    await browser.close();
    await fs.writeFile(
      path.join(reportDir, "summary.json"),
      JSON.stringify(summary, null, 2),
    );

    if (summary.totals.violations > 0) {
      console.error(
        `\nAccessibility check failed: ${summary.totals.violations} violation(s) found across ${summary.totals.pagesScanned} page(s).`,
      );
      process.exitCode = 1;
      return;
    }

    console.log("Accessibility check passed: no violations found.");
  } finally {
    if (fixtureGateway) await fixtureGateway.close();
    if (serverProcess) {
      try {
        if (process.platform !== "win32") {
          process.kill(-serverProcess.pid, "SIGTERM");
        } else {
          serverProcess.kill("SIGTERM");
        }
      } catch {
        try {
          serverProcess.kill("SIGTERM");
        } catch {
          // Ignore cleanup failures; the process may already have exited.
        }
      }
    }
  }
}

main().catch((error) => {
  console.error("Accessibility check failed unexpectedly:", error);
  process.exit(1);
});
