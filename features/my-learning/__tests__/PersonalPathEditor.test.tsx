import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PersonalPathEditor from "../PersonalPathEditor";
import { savePath } from "../api";
import { RequestError } from "@/features/auth/api";
jest.mock("../api", () => ({ savePath: jest.fn() }));
const privateRequest = jest.fn();

test.each([0, 409])(
  "reconciles a path save after status %i",
  async (status) => {
    const save = jest.mocked(savePath);
    save.mockClear().mockRejectedValueOnce(new RequestError(status));
    const reload = jest.fn().mockResolvedValue(undefined);
    render(
      <PersonalPathEditor
        privateRequest={privateRequest}
        bookmarks={[{ id: "b1", materialId: "one", createdAt: "" }]}
        onSaved={reload}
        onCancel={jest.fn()}
        collectionRevision={12}
      />,
    );
    const title = screen.getByLabelText("Title");
    fireEvent.change(title, { target: { value: "Sequence" } });
    fireEvent.click(screen.getByLabelText("Add Material one to path"));
    fireEvent.click(screen.getByRole("button", { name: "Save path" }));
    expect(await screen.findByRole("alert")).toHaveFocus();
    expect(title).toBeDisabled();
    if (status === 409) {
      expect(screen.getByRole("button", { name: "Save path" })).toBeDisabled();
      fireEvent.click(
        screen.getByRole("button", { name: "Reload and review" }),
      );
      expect(save).toHaveBeenCalledTimes(1);
    } else {
      fireEvent.click(screen.getByRole("button", { name: "Retry save" }));
      expect(save.mock.calls[1]?.[1]).toBe(save.mock.calls[0]?.[1]);
    }
    await waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1);
    });
  },
);

test("creates a path with selected materials in the chosen order", async () => {
  (savePath as jest.Mock).mockResolvedValue(undefined);
  const onSaved = jest.fn().mockResolvedValue(undefined);
  render(
    <PersonalPathEditor
      privateRequest={privateRequest}
      bookmarks={[
        { id: "b1", materialId: "one", createdAt: "" },
        { id: "b2", materialId: "two", createdAt: "" },
      ]}
      onSaved={onSaved}
      onCancel={jest.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Sequence" },
  });
  fireEvent.click(screen.getByLabelText("Add Material one to path"));
  fireEvent.click(screen.getByLabelText("Add Material two to path"));
  fireEvent.click(screen.getByRole("button", { name: "Move Material two up" }));
  fireEvent.click(screen.getByRole("button", { name: "Save path" }));
  await waitFor(() => {
    expect(savePath).toHaveBeenCalledWith(
      privateRequest,
      {
        title: "Sequence",
        description: null,
        goal: null,
        operationId: expect.any(String) as unknown,
        items: [
          { materialId: "two", source: "bookmarks", position: 0 },
          { materialId: "one", source: "bookmarks", position: 1 },
        ],
      },
      undefined,
    );
  });
  expect(onSaved).toHaveBeenCalled();
});
test("adds a Training Library material without a bookmark", async () => {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    json: () =>
      Promise.resolve({
        items: [{ id: "library-only", title: "Slurm jobs" }],
        totalPages: 1,
      }),
  });
  const originalFetch = global.fetch;
  global.fetch = fetchMock;
  try {
    (savePath as jest.Mock).mockResolvedValue(undefined);
    render(
      <PersonalPathEditor
        privateRequest={privateRequest}
        bookmarks={[]}
        onSaved={jest.fn().mockResolvedValue(undefined)}
        onCancel={jest.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Slurm" },
    });
    fireEvent.change(screen.getByLabelText("Find a material"), {
      target: { value: "Slurm jobs" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Slurm jobs to path" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save path" }));
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("term=Slurm+jobs"),
      expect.objectContaining({ credentials: "omit" }),
    );
    await waitFor(() => {
      expect(savePath).toHaveBeenCalledWith(
        privateRequest,
        {
          title: "Slurm",
          description: null,
          goal: null,
          operationId: expect.any(String) as unknown,
          items: [
            { materialId: "library-only", source: "library", position: 0 },
          ],
        },
        undefined,
      );
    });
  } finally {
    global.fetch = originalFetch;
  }
});
test("metadata-only edit preserves unavailable items", async () => {
  (savePath as jest.Mock).mockResolvedValue(undefined);
  render(
    <PersonalPathEditor
      privateRequest={privateRequest}
      path={{
        id: "p",
        title: "Old",
        description: null,
        items: [{ position: 0, materialId: "missing" }],
      }}
      bookmarks={[]}
      onSaved={jest.fn().mockResolvedValue(undefined)}
      onCancel={jest.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "New" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save path" }));
  await waitFor(() => {
    expect(savePath).toHaveBeenCalledWith(
      privateRequest,
      {
        title: "New",
        operationId: expect.any(String) as unknown,
      },
      "p",
    );
  });
});
test("clears a goal without trimming or resubmitting longer legacy fields", async () => {
  const save = jest.mocked(savePath);
  save.mockClear().mockResolvedValue(undefined);
  const old = {
    id: "p",
    revision: 9,
    title: "X".repeat(101),
    description: "Y".repeat(501),
    goal: "Run a job",
    items: [{ position: 0, materialId: "missing" }],
  };
  render(
    <PersonalPathEditor
      privateRequest={privateRequest}
      path={old}
      bookmarks={[]}
      onSaved={jest.fn().mockResolvedValue(undefined)}
      onCancel={jest.fn()}
    />,
  );
  expect(screen.getByLabelText("Title")).toHaveValue(old.title);
  expect(screen.getByLabelText("Description")).toHaveValue(old.description);
  fireEvent.change(screen.getByLabelText(/your goal/), {
    target: { value: "" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save path" }));
  await waitFor(() => {
    expect(save).toHaveBeenCalledWith(
      privateRequest,
      {
        goal: null,
        revision: 9,
        operationId: expect.any(String) as unknown,
      },
      "p",
    );
  });
});
