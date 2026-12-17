import assert from "node:assert/strict";
/** @typedef {import("playwright").Page} Page */
/** @typedef {import("playwright").Route} Route */

export function pathFixture() {
  const state = { owner: "test", deleted: false, conflicts: 0 };
  const path = {
    id: "owner-entry",
    title: "First path",
    revision: 3,
    items: [
      {
        materialId: "test",
        position: 0,
        material: { id: "test", iconKey: "python", title: "Python for HPC" },
      },
      { materialId: "retired", position: 1, material: null },
    ],
  };
  /** @param {Route} route @param {string} endpoint */
  async function reply(route, endpoint) {
    const visible = state.owner === "test" && !state.deleted;
    if (endpoint === "/me/learning-paths")
      return route.fulfill({ json: visible ? [path] : [] });
    if (!visible || endpoint !== "/me/learning-paths/owner-entry")
      return route.fulfill({ status: 404, json: {} });
    const request = route.request();
    if (request.method() === "PATCH") {
      state.conflicts++;
      return route.fulfill({ status: 409, json: {} });
    }
    if (request.method() === "DELETE") {
      assert.deepEqual(request.postDataJSON(), { revision: 3 });
      state.deleted = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: path });
  }
  return { state, reply };
}

/** @param {Page} page @param {string} origin @param {ReturnType<typeof pathFixture>} fixture */
export async function checkPaths(page, origin, { state }) {
  const url = origin + "/my-learning/paths/owner-entry";
  state.owner = "other";
  await page.goto(url);
  await page.getByText("This path is unavailable.").waitFor();
  assert.equal(await page.getByText("First path").count(), 0);
  state.owner = "test";
  await page.goto(origin + "/my-learning#personal-paths");
  await page.getByRole("link", { name: /View path/ }).click();
  await page.waitForURL(url);
  await page.getByText("Material retired unavailable").waitFor();
  const dialog = page.getByRole("dialog");
  const edit = page.getByRole("button", { name: "Edit First path" });
  const remove = page.getByRole("button", { name: "Delete First path" });
  await edit.click();
  const title = dialog.getByLabel("Title");
  await title.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.ok(
    await edit.evaluate((node) => node.matches(":focus")),
    "Edit focus after Escape",
  );
  await edit.click();
  const save = dialog.getByRole("button", { name: "Save path" });
  await title.fill("   ");
  assert.ok(await save.isDisabled());
  await checkLengths(page);
  await save.click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(state.conflicts, 1);
  assert.ok(await save.isDisabled());
  await dialog.getByRole("button", { name: "Reload and review" }).click();
  await dialog.waitFor({ state: "detached" });
  await remove.click();
  await dialog.getByText("Keep path").waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.ok(!state.deleted);
  assert.ok(
    await remove.evaluate((node) => node.matches(":focus")),
    "Delete focus after Escape",
  );
  await remove.click();
  await dialog.getByRole("button", { name: "Delete path" }).click();
  await page.waitForURL(origin + "/my-learning#personal-paths");
  await page.getByText(/created a path yet/).waitFor();
  assert.ok(state.deleted);
  await page.goto(url);
  await page.getByText("This path is unavailable.").waitFor();
}

/** @param {Page} page */
async function checkLengths(page) {
  const dialog = page.getByRole("dialog");
  for (const { field, limit } of [
    { field: /Title/, limit: 100 },
    { field: /Description/, limit: 500 },
    { field: /your goal/, limit: 250 },
  ]) {
    const control = dialog.getByLabel(field);
    await control.fill("x".repeat(limit + 1));
    assert.equal((await control.inputValue()).length, limit);
  }
}
