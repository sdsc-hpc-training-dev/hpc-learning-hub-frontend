/* eslint-disable no-undef, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/restrict-template-expressions */

async function scanSelectFilters(page, viewportName, scan) {
  const filters = page.locator(".catalog-filters select");
  for (let index = 0; index < (await filters.count()); index += 1) {
    const filter = filters.nth(index);
    const options = await filter
      .locator("option")
      .evaluateAll((elements) =>
        elements
          .filter((element) => element.value && !element.disabled)
          .map((element) => element.value),
      );
    for (const value of options) {
      await filter.selectOption(value);
      const parameter = (await filter.getAttribute("id")).replace(
        "catalog-",
        "",
      );
      const defaultSort = parameter === "sort" && value === "recommended";
      await page.waitForURL((url) =>
        defaultSort
          ? !url.searchParams.has(parameter)
          : url.searchParams.get(parameter) === value,
      );
      if (defaultSort) {
        await page.waitForFunction(() => !document.querySelector(".filter-chip"));
        await scan(`${viewportName}: recommended sort without a filter chip`);
        continue;
      }
      await page.locator(".filter-chip").first().waitFor();
      await scan(
        `${viewportName}: ${await filter.getAttribute("id")}=${value}`,
      );
      await page.locator(".filter-chip").first().focus();
      await page.locator(".filter-chip").first().press("Enter");
      await page.waitForFunction(() => !document.querySelector(".filter-chip"));
      await page.waitForURL((url) => !url.searchParams.has(parameter));
      await scan(`${viewportName}: filter removed`);
    }
  }
}

async function scanDateFilter(page, viewportName, scan) {
  await page.locator("#catalog-date").fill("1900-01-01");
  await page.waitForURL((url) => url.searchParams.get("date") === "1900-01-01");
  await page.locator(".empty-state").waitFor();
  await scan(`${viewportName}: date filter and empty results`);
  const reset = page
    .locator(".empty-state")
    .getByRole("button", { name: "Reset filters" });
  await reset.focus();
  await reset.press("Enter");
  await page.waitForFunction(() => !document.querySelector(".filter-chip"));
  await scan(`${viewportName}: reset filters`);
}

// Axe cannot evaluate text against a photo. Sample the brightest point
// behind each text box, with the text hidden but its layout unchanged.
async function checkTabletContrast(page) {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.evaluate(() => document.fonts.ready);
  for (const [selector, minimum] of [[".hero h1", 3], [".hero .lede", 4.5]]) {
    const text = page.locator(selector);
    const background = await text.screenshot({
      style: ".hero * { -webkit-text-fill-color: transparent !important; }",
    });
    const ratio = await text.evaluate(async (element, png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      const luminance = (red, green, blue) => {
        const linear = (value) => {
          const v = value / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
      };
      ctx.fillStyle = getComputedStyle(element).color;
      ctx.fillRect(0, 0, 1, 1);
      const foreground = luminance(...ctx.getImageData(0, 0, 1, 1).data);
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
      let brightest = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const [red, green, blue] = pixels.subarray(i, i + 3);
        brightest = Math.max(brightest, luminance(red, green, blue));
      }
      return (foreground + 0.05) / (brightest + 0.05);
    }, background.toString("base64"));
    if (!Number.isFinite(ratio) || ratio < minimum) {
      throw new Error(`${selector} tablet contrast ${ratio}:1 below ${minimum}:1`);
    }
  }
}

async function scanActionCards(page, viewportName, scan) {
  const actions = page.locator(".route-action");
  for (let index = 0; index < (await actions.count()); index += 1) {
    const action = actions.nth(index);
    await action.hover();
    await scan(`${viewportName}: action ${index + 1} hover`);
    await page.mouse.move(0, 0);
    await action.focus();
    await scan(`${viewportName}: action ${index + 1} focus`);
  }
}

async function checkHomeGroups(page) {
  const namedWrappers = page.locator(
    ".site-brand-lockup[aria-label], .hero-actions[aria-label]:not([role='group']), .home-topic-grid[aria-label]:not([role='group'])",
  );
  if (await namedWrappers.count()) {
    throw new Error("Name the links instead of their generic layout wrappers.");
  }
  await checkTabletContrast(page);
}

export async function scanInteractions(page, route, scan) {
  if (new URL(route).pathname === "/") await checkHomeGroups(page);
  const disclosureSelector = ["header", "main", "footer"]
    .flatMap((region) => [
      `${region} button[aria-expanded="false"]`,
      `${region} details > summary`,
    ])
    .join(", ");
  for (const viewport of [
    { name: "desktop", width: 1280, height: 720 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await scan(`${viewport.name}: initial`);
    await scanActionCards(page, viewport.name, scan);

    const disclosures = page.locator(disclosureSelector);
    const disclosureCount = await disclosures.count();
    for (let index = 0; index < disclosureCount; index += 1) {
      // Restore the same initial state before testing each disclosure.
      await page.goto(route, { waitUntil: "load" });
      const control = page.locator(disclosureSelector).nth(index);
      if (!(await control.isVisible())) continue;
      const element = await control.elementHandle();
      await control.focus();
      await control.press("Enter");
      await page.waitForFunction(
        (element) =>
          element.tagName === "SUMMARY"
            ? element.parentElement.open
            : element.getAttribute("aria-expanded") === "true",
        element,
      );
      await scan(`${viewport.name}: disclosure ${index + 1} open`);
    }

    await page.goto(route, { waitUntil: "load" });
    const routeUrl = new URL(route);
    if (routeUrl.pathname !== "/materials" || routeUrl.search) continue;

    await scanSelectFilters(page, viewport.name, scan);

    await scanDateFilter(page, viewport.name, scan);

    // A real keyword exposes the dynamically rendered removal button.
    await page.locator("#catalog-search").fill("computing");
    await page.locator("#catalog-search").press("Enter");
    await page.waitForURL(
      (url) => url.searchParams.get("query") === "computing",
    );
    await page.locator(".filter-chip").first().waitFor();
    await scan(`${viewport.name}: search active`);
    await page
      .locator(".catalog-toolbar")
      .getByRole("button", { name: "Reset filters" })
      .click();
    await page.waitForFunction(() => !document.querySelector(".filter-chip"));
    await page.waitForURL((url) => !url.searchParams.has("query"));
    await scan(`${viewport.name}: search reset`);
  }
}
