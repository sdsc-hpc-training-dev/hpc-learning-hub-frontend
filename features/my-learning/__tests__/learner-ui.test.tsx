import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import AccountsPage from "@/app/account/page";
import { SessionProvider as AuthSessionProvider } from "@/features/auth/SessionProvider";
import { LearnerProfileProvider } from "../LearnerProfileProvider";
import {
  HomeFeedbackLink,
  LearnerWelcome,
} from "@/features/start-here/LearnerWelcome";
import type { ReactNode } from "react";
import SignOutButton from "@/features/auth/SignOutButton";
import MyLearningView from "../MyLearningView";
import SaveMaterialButton from "../SaveMaterialButton";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
function SessionProvider({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <AuthSessionProvider>
      <LearnerProfileProvider>{children}</LearnerProfileProvider>
    </AuthSessionProvider>
  );
}

const account = {
  id: "user",
  username: "learner",
  email: null,
  role: "learner",
  sessionContext: "f23c8ef5-32d8-4c90-8723-1075417f6789",
};
const bookmarks = [
  { id: "bookmark-1", materialId: "one", createdAt: "" },
  { id: "bookmark-2", materialId: "two", createdAt: "" },
];
const initialPath = {
  id: "path-1",
  title: "Original path",
  revision: 1,
  description: null,
  items: [
    {
      materialId: "one",
      material: { id: "one", title: "First material" },
      position: 0,
    },
    {
      materialId: "two",
      position: 1,
      material: { id: "two", title: "Second material" },
    },
  ],
};

function reply(body: unknown, status = 200, headers?: HeadersInit): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body)),
  } as Response;
}

function requestUrl(input: RequestInfo | URL) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

// eslint-disable-next-line max-lines-per-function -- Keep the fixture state and HTTP contract together.
function mockBackend(
  anonymous = false,
  empty = false,
  logoutStatus = 204,
  setupComplete = true,
  previous = {},
) {
  let collectionRevision = 0;
  let saved = empty ? [] : [...bookmarks];
  let paths = empty ? [] : [initialPath];
  let profile = {
    displayName: setupComplete ? "River Lee" : (null as string | null),
    email: "learner@example.test",
    topics: [] as string[],
    setupComplete,
    revision: 0,
    preferencesAvailable: true,
    preferences: {},
    vocabularyVersion: "pilot-1",
    ...previous,
  };
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity, max-lines-per-function
  const fetchMock = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(input);
    const method = init?.method ?? "GET";
    if (url === "/api/account-config")
      return Promise.resolve(reply({ enabled: true }));
    if (url === "/api/v1/me")
      return Promise.resolve(anonymous ? reply({}, 401) : reply(account));
    if (url === "/api/v1/auth/logout" && method === "POST")
      return Promise.resolve(reply(undefined, logoutStatus));
    if (
      url.startsWith("/api/v1/me/") &&
      new Headers(init?.headers).get("X-Learning-Hub-Session") !==
        account.sessionContext
    )
      return Promise.resolve(
        reply({}, 409, { "X-Learning-Hub-Session-Mismatch": "1" }),
      );
    if (url === "/api/v1/me/bookmarks" && method === "GET")
      return Promise.resolve(reply(saved));
    if (url === "/api/v1/me/collections/query") {
      const { view, kind } = JSON.parse(
        typeof init?.body === "string" ? init.body : "{}",
      ) as {
        view: string;
        kind: string;
      };
      const rows = bookmarks.map((b) => ({
        id: b.materialId,
        saved: saved.includes(b),
        available: true,
        title: b.materialId === "one" ? "First material" : "Second material",
      }));
      const items =
        kind === "material"
          ? rows.filter((i) => i.saved === (view === "saved"))
          : [];
      return Promise.resolve(
        reply({
          items,
          revision: collectionRevision,
          page: 1,
          range: [1, items.length],
          total: items.length,
          counts: {
            material: saved.length,
            publicPath: 0,
            personal: paths.length,
          },
          snapshot: "s",
        }),
      );
    }
    if (url === "/api/v1/me/collections/material/one" && method === "PUT") {
      const body = typeof init?.body === "string" ? init.body : "{}";
      saved = body.includes('"saved":true')
        ? [...saved, bookmarks[0]]
        : saved.filter((b) => b.materialId !== "one");
      return Promise.resolve(reply({ revision: ++collectionRevision }));
    }
    if (url === "/api/v1/me/bookmarks" && method === "POST") {
      saved = [...saved, bookmarks[0]];
      return Promise.resolve(reply(bookmarks[0], 201));
    }
    if (url === "/api/v1/me/profile" && method === "GET")
      return Promise.resolve(reply(profile));
    if (url === "/api/v1/me/profile" && method === "PATCH") {
      const data = JSON.parse(
        typeof init?.body === "string" ? init.body : "{}",
      ) as {
        displayName: string | null;
        topics: string[];
      };
      profile = { ...profile, ...data, setupComplete: true };
      return Promise.resolve(reply(profile));
    }
    if (url === "/api/v1/me/bookmarks/one" && method === "DELETE") {
      saved = saved.filter((item) => item.materialId !== "one");
      return Promise.resolve(reply(undefined, 204));
    }
    if (url === "/api/v1/me/learning-paths/path-1" && method === "GET")
      return Promise.resolve(reply(initialPath));
    if (url === "/api/v1/me/learning-paths" && method === "GET")
      return Promise.resolve(reply(paths));
    if (url === "/api/v1/me/learning-paths/path-1" && method === "PATCH") {
      const data = JSON.parse(
        typeof init?.body === "string" ? init.body : "{}",
      ) as {
        title: string;
        description: null;
        items: typeof initialPath.items;
      };
      paths = [{ ...initialPath, ...data }];
      return Promise.resolve(reply(paths[0]));
    }
    if (url === "/api/v1/me/learning-paths/path-1" && method === "DELETE") {
      paths = [];
      return Promise.resolve(reply(undefined, 204));
    }
    if (url.startsWith("/api/v1/materials/")) {
      return Promise.resolve(
        reply({
          title: url.endsWith("/one") ? "First material" : "Second material",
        }),
      );
    }
    return Promise.resolve(reply({}, 404));
  });
  global.fetch = fetchMock as typeof fetch;
  return fetchMock;
}

afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

test("a denied callback shows a friendly sign-in retry without displaying query details", async () => {
  const fetchMock = mockBackend(true);
  window.history.replaceState({}, "", "/account?status=denied");
  render(
    <SessionProvider>
      <AccountsPage />
    </SessionProvider>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Sign-in was not completed",
  );
  expect(
    await screen.findByRole("link", { name: "Sign in with CILogon" }),
  ).toHaveAttribute("href", "/api/v1/auth/cilogon/login");
  expect(screen.queryByText(/status=denied/)).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalledWith(
    expect.stringContaining("/auth/cilogon/callback"),
    expect.anything(),
  );
});

beforeEach(() => {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
});
test.each([204, 503])(
  "bound logout clears private content only on success (%i)",
  async (status) => {
    const calls = mockBackend(false, false, status);
    render(
      <SessionProvider>
        <SignOutButton />
        <MyLearningView />
      </SessionProvider>,
    );
    await screen.findByText("Bookmarked materials");
    fireEvent.click(screen.getByText("Sign out"));
    if (status === 204) {
      await screen.findByText(/Sign in with CILogon/);
      expect(screen.queryByText("Bookmarked materials")).toBeNull();
    } else {
      await screen.findByText(/Sign-out could not/);
      expect(screen.getByText("Sign out")).toBeEnabled();
      expect(screen.getByText("Bookmarked materials")).toBeVisible();
    }
    expect(calls).toHaveBeenCalledWith(
      "/api/v1/auth/logout",
      expect.objectContaining({ method: "POST" }),
    );
  },
);
test("unstar is reversible and saved public paths remain separate", async () => {
  mockBackend();
  render(
    <SessionProvider>
      <MyLearningView />
    </SessionProvider>,
  );
  const star = await screen.findByRole("button", {
    name: "Bookmark: First material",
    pressed: true,
  });
  const slot = document.querySelector("#saved-one")?.parentElement;
  fireEvent.click(star);
  await waitFor(() => {
    expect(slot?.firstElementChild?.id).toBe("saved-one");
    expect(document.querySelector("#saved-one button")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
  fireEvent.click(
    screen.getAllByRole("button", { name: /Bookmark: First material/ })[0],
  );
  await waitFor(() => {
    expect(document.querySelector("#saved-one button")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
  fireEvent.click(screen.getByRole("tab", { name: /Saved public/ }));
  expect(await screen.findByText("No saved public paths yet.")).toBeVisible();
  expect(screen.queryByText("First material")).toBeNull();
});
test("empty accounts have no example paths or open editor", async () => {
  mockBackend(false, true);
  render(
    <SessionProvider>
      <MyLearningView />
    </SessionProvider>,
  );
  await screen.findByText("No saved materials yet.");
  fireEvent.click(screen.getByRole("tab", { name: /My paths/ }));
  expect(await screen.findByText(/haven’t created/)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
});
test("personal detail asks only for the selected path", async () => {
  const calls = mockBackend();
  render(
    <SessionProvider>
      <MyLearningView pathId="path-1" />
    </SessionProvider>,
  );
  expect(
    await screen.findByRole("heading", { name: "Original path" }),
  ).toBeVisible();
  expect(
    calls.mock.calls.some(
      ([url]) => requestUrl(url) === "/api/v1/me/learning-paths",
    ),
  ).toBe(false);
});
test("contact changes are atomic, cancelable, and only first name is used", async () => {
  const calls = mockBackend();
  render(
    <SessionProvider>
      <AccountsPage />
      <LearnerWelcome />
      <HomeFeedbackLink />
    </SessionProvider>,
  );
  expect(
    await screen.findByDisplayValue("learner@example.test"),
  ).toHaveAttribute("readonly");
  const field = screen.getByLabelText(/Preferred name/);
  fireEvent.change(field, { target: { value: "Kim Nguyen" } });
  fireEvent.click(screen.getByText("Cancel"));
  expect(field).toHaveValue("River Lee");
  expect(mockPush).toHaveBeenCalledWith("/my-learning");
  mockPush.mockClear();
  fireEvent.change(field, { target: { value: "Kim Nguyen" } });
  fireEvent.click(screen.getByText("Save changes"));
  await screen.findByText(/Hello Kim,/);
  expect(mockPush).toHaveBeenCalledWith("/my-learning");
  expect(screen.getByText(/what you think, Kim/)).toHaveAttribute(
    "href",
    "/feedback?returnTo=%2F",
  );
  expect(calls).toHaveBeenCalledWith(
    "/api/v1/me/profile",
    expect.objectContaining({
      method: "PATCH",
      body: expect.stringContaining("Kim Nguyen") as unknown,
    }),
  );
});
test("earlier answers are reviewable without silently resubmitting them", async () => {
  const calls = mockBackend(false, false, 204, false, {
    previousName: "A-B",
    previousChoices: [{ group: "topics", values: ["data-management"] }],
  });
  render(
    <SessionProvider>
      <MyLearningView />
    </SessionProvider>,
  );
  expect(await screen.findByText("A-B")).toBeVisible();
  expect(screen.getByText("Topics: data-management")).toBeVisible();
  expect(screen.getByText(/once you confirm it/)).toBeVisible();
  expect(screen.getByText("Continue")).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Preferred name/), {
    target: { value: "Taylor" },
  });
  fireEvent.click(screen.getByText("Continue"));
  await screen.findByText("Thanks, Taylor!");
  const patch = calls.mock.calls.find(
    ([, init]) => init?.method === "PATCH",
  )?.[1]?.body;
  expect(typeof patch === "string" && JSON.parse(patch)).toEqual({
    displayName: "Taylor",
    additionalEmail: null,
    revision: 0,
  });
});

test("a required preferred name gates private reads and starts five optional questions", async () => {
  const calls = mockBackend(false, false, 204, false);
  render(
    <SessionProvider>
      <MyLearningView />
    </SessionProvider>,
  );
  const field = await screen.findByLabelText(/Preferred name/);
  const button = screen.getByText("Continue");
  for (const value of ["", "Li", "Sam-4", "a".repeat(51)]) {
    fireEvent.change(field, { target: { value } });
    expect(button).toBeDisabled();
  }
  expect(screen.queryByText(/Skip/)).toBeNull();
  expect(
    calls.mock.calls.some(([url]) => requestUrl(url).includes("/bookmarks")),
  ).toBe(false);
  fireEvent.change(field, { target: { value: "Renée Lee" } });
  jest.useFakeTimers();
  try {
    await act(async () => {
      await Promise.resolve();
      fireEvent.click(button);
    });
    expect(screen.getByText("Thanks, Renée!")).toBeVisible();
    act(() => {
      jest.advanceTimersByTime(3825);
    });
    expect(
      screen.getByText("Hi Renée, what would you like to learn?"),
    ).toBeVisible();
    fireEvent.click(screen.getByLabelText("Python"));
    await act(async () => {
      await Promise.resolve();
      fireEvent.click(screen.getByText("Next"));
    });
    expect(screen.getByText("Got it, Renée!")).toBeVisible();
    act(() => {
      jest.advanceTimersByTime(2775);
    });
    fireEvent.click(screen.getByText("Back"));
    expect(screen.getByLabelText("Python")).toBeChecked();
    for (let i = 1; i < 5; i++) {
      fireEvent.click(screen.getByText("Skip for now"));
      expect(screen.getByText("No problem, Renée.")).toBeVisible();
      act(() => {
        jest.advanceTimersByTime(2100);
      });
      expect(
        screen.getByText("Question " + String(i + 1) + " of 5 · Optional"),
      ).toBeVisible();
    }
    expect(screen.getByText(/One last thing, Renée/)).toBeVisible();
  } finally {
    jest.useRealTimers();
  }
});
test("a card bookmark updates the matching detail star without navigation", async () => {
  const fetchMock = mockBackend(false, true);
  render(
    <SessionProvider>
      <SaveMaterialButton
        materialId="one"
        materialTitle="First material"
        placement="card"
      />
      <SaveMaterialButton materialId="one" placement="detail" />
    </SessionProvider>,
  );
  const card = await screen.findByRole("button", {
    name: "Bookmark: First material",
  });
  await waitFor(() => {
    expect(card).toBeEnabled();
  });
  fireEvent.click(card);
  await waitFor(() => {
    expect(card).toHaveAttribute("aria-pressed", "true");
  });
  const detail = screen.getByRole("button", {
    name: "Bookmark material",
    pressed: true,
  });
  fireEvent.click(detail);
  await waitFor(() => {
    expect(card).toHaveAttribute("aria-pressed", "false");
  });
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/v1/me/collections/material/one",
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ saved: true, revision: 0 }),
    }),
  );
});

test("editing a path submits the updated order and refreshes the view", async () => {
  const calls = mockBackend();
  render(
    <SessionProvider>
      <MyLearningView />
    </SessionProvider>,
  );
  fireEvent.click(await screen.findByRole("tab", { name: /My paths/ }));
  fireEvent.click(await screen.findByLabelText("Edit Original path"));
  fireEvent.click(await screen.findByLabelText("Move Second material up"));
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Reordered" },
  });
  fireEvent.click(screen.getByText("Save path"));
  await screen.findByText("Reordered");
  const patch = calls.mock.calls.find(([, init]) => init?.method === "PATCH");
  expect(
    JSON.parse(typeof patch?.[1]?.body === "string" ? patch[1].body : "{}"),
  ).toMatchObject({
    revision: 1,
    collectionRevision: 0,
    items: [
      { materialId: "two", position: 0 },
      { materialId: "one", position: 1 },
    ],
  });
});
test("deleting a path requires confirmation and refreshes the view", async () => {
  const fetchMock = mockBackend();
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
  render(
    <SessionProvider>
      <MyLearningView />
    </SessionProvider>,
  );
  fireEvent.click(await screen.findByRole("tab", { name: /My paths/ }));
  await screen.findByRole("heading", { name: "Original path" });
  fireEvent.click(screen.getByRole("button", { name: "Delete Original path" }));
  const dialog = screen.getByRole("dialog", {
    name: "Delete this learning path?",
  });
  expect(dialog).toHaveTextContent("Original path");
  expect(
    within(dialog).getByRole("button", { name: "Keep path" }),
  ).toHaveFocus();
  fireEvent.click(within(dialog).getByRole("button", { name: "Keep path" }));
  expect(fetchMock).not.toHaveBeenCalledWith(
    "/api/v1/me/learning-paths/path-1",
    expect.objectContaining({ method: "DELETE" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete Original path" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Delete path",
    }),
  );
  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/me/learning-paths/path-1",
      expect.objectContaining({ method: "DELETE", credentials: "same-origin" }),
    );
  });
  await waitFor(() => {
    expect(
      screen.queryByRole("heading", { name: "Original path" }),
    ).not.toBeInTheDocument();
  });
});
