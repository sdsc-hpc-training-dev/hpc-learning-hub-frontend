import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Collection from "../Collection";
import type { LearnerRequest } from "@/features/auth/api";

function fixture(loseFirst = false) {
  const saved: string[] = [];
  const attempts: number[] = [];
  const request = jest.fn(async (path: string, init: RequestInit) => {
    await Promise.resolve();
    if (typeof init.body !== "string") throw new Error("Expected JSON");
    const body = JSON.parse(init.body) as {
      revision: number;
      view: string;
    };
    if (init.method === "PUT") {
      attempts.push(body.revision);
      if (body.revision !== saved.length) throw new Error("Conflict");
      saved.unshift(path.split("/").at(-1) ?? "");
      if (loseFirst && attempts.length === 1)
        throw new Error("Lost acknowledgement");
      return { revision: saved.length };
    }
    const ids =
      body.view === "saved"
        ? saved
        : ["one", "two", "three"].filter((id) => !saved.includes(id));
    return {
      revision: saved.length,
      snapshot: "test",
      items: ids.map((id) => ({
        id,
        title: id,
        saved: saved.includes(id),
        available: true,
      })),
      page: 1,
      total: ids.length,
      range: [1, ids.length],
      counts: { material: saved.length, publicPath: 0, personal: 0 },
    };
  });
  return { saved, attempts, request: request as unknown as LearnerRequest };
}
beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: true }),
  });
});
afterAll(() => {
  Reflect.deleteProperty(window, "matchMedia");
});
test.each(["material", "publicPath"] as const)(
  "serializes three quick %s saves and hints only the last",
  async (kind) => {
    const { saved, attempts, request } = fixture();
    render(<Collection request={request} kind={kind} updated={jest.fn()} />);
    const stars = await screen.findAllByRole("button", { name: /Bookmark:/ });
    for (const button of stars) fireEvent.click(button);
    await waitFor(() => {
      expect(saved).toEqual(["three", "two", "one"]);
    });
    expect(attempts).toEqual([0, 1, 2]);
    const link = await screen.findByRole("link", { name: /Check your new/ });
    expect(link).toHaveAttribute("href", "#saved-three");
    expect(
      screen.getAllByRole("link", { name: /Check your new/ }),
    ).toHaveLength(1);
  },
);
test("a lost write response reloads both lists before any new intent without replaying the write", async () => {
  const { saved, attempts, request } = fixture(true);
  render(<Collection request={request} kind="material" updated={jest.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Bookmark: one" }));
  await screen.findByRole("button", { name: "Bookmark: one", pressed: true });
  expect(attempts).toEqual([0]);
  expect(screen.queryByRole("link", { name: /Check your new/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Bookmark: two" }));
  await waitFor(() => {
    expect(saved).toEqual(["two", "one"]);
  });
  expect(attempts).toEqual([0, 1]);
});
function eightBookmarks() {
  let ids = Array.from({ length: 8 }, (_, i) => String(i + 1));
  let revision = 0;
  const fake = jest.fn(async (path: string, init: RequestInit) => {
    await Promise.resolve();
    if (typeof init.body !== "string") throw new Error("Expected JSON");
    const data = JSON.parse(init.body) as {
      view: string;
      saved: boolean;
      page: number;
    };
    if (init.method === "PUT") {
      const id = path.split("/").at(-1) ?? "";
      ids = data.saved ? [id, ...ids] : ids.filter((v) => v !== id);
      return { revision: ++revision };
    }
    const page = Math.min(data.page, Math.ceil(ids.length / 6));
    const list = data.view === "saved" ? ids : [];
    return {
      revision,
      page,
      snapshot: "a",
      total: list.length,
      counts: { material: ids.length },
      range: [1, 6],
      items: list
        .slice((page - 1) * 6, page * 6)
        .map((id) => ({ id, saved: true, title: id, available: true })),
    };
  });
  return fake as unknown as LearnerRequest;
}
test("undo slots keep the six-card boundary and page order until the tab changes", async () => {
  render(
    <Collection
      request={eightBookmarks()}
      kind="material"
      updated={jest.fn()}
    />,
  );
  const positions = () =>
    Array.from(document.querySelectorAll("article"), (el) => el.id);
  const update = async (id: string, pressed: boolean) => {
    const name = "Bookmark: " + id;
    fireEvent.click(
      await screen.findByRole("button", { name, pressed: !pressed }),
    );
    await screen.findByRole("button", { name, pressed });
  };
  await update("2", false);
  await update("4", false);
  expect(positions()).toEqual([
    "saved-1",
    "saved-2",
    "saved-3",
    "saved-4",
    "saved-5",
    "saved-6",
  ]);
  fireEvent.click(screen.getByText("Next"));
  await waitFor(() => {
    expect(positions()).toEqual(["saved-7", "saved-8"]);
  });
  fireEvent.click(screen.getByText("Previous"));
  await update("2", true);
  expect(positions()).toEqual([
    "saved-2",
    "saved-1",
    "saved-3",
    "saved-4",
    "saved-5",
    "saved-6",
  ]);
});

test.each(["revision", "snapshot"])(
  "never merges a stale public path page after a %s change",
  async (field) => {
    let stale = true;
    const fake = jest.fn(async (_: string, init: RequestInit) => {
      await Promise.resolve();
      if (typeof init.body !== "string") throw new Error("Expected JSON");
      const { view, page } = JSON.parse(init.body) as {
        view: string;
        page: number;
      };
      const available = page === 1 ? ["one", "two", "three"] : ["four"];
      const ids = view === "saved" ? [] : available;
      const changed = stale && page === 2;
      return {
        page,
        snapshot: changed && field === "snapshot" ? "old" : "current",
        revision: changed && field === "revision" ? 0 : 1,
        total: view === "saved" ? 0 : 4,
        counts: { publicPath: 0 },
        range: [1, ids.length],
        items: ids.map((id) => ({
          id,
          title: id,
          saved: false,
          available: true,
        })),
      };
    });
    render(
      <Collection
        kind="publicPath"
        request={fake as unknown as LearnerRequest}
        updated={jest.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more paths" }),
    );
    const reload = await screen.findByRole("button", { name: "Reload" });
    expect(screen.queryByText("four")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Bookmark: one" }),
    ).toBeDisabled();
    stale = false;
    fireEvent.click(reload);
    expect(
      await screen.findByRole("button", { name: "Bookmark: four" }),
    ).toBeEnabled();
  },
);
