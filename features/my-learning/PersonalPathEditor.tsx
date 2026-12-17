"use client";
import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { RequestError, type LearnerRequest } from "@/features/auth/api";
import {
  savePath,
  type PathInput,
  type Bookmark,
  type PersonalPath,
} from "./api";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import PathMaterialPicker from "./PathMaterialPicker";

// PATCH must not revalidate or normalize untouched legacy fields.
function pathText(
  path: PersonalPath | undefined,
  title: string,
  description: string,
  goal: string,
) {
  const fields: PathInput = {
    title: title.trim(),
    description: description.trim() || null,
    goal: goal.trim() || null,
  };
  if (path) {
    if (title === path.title) delete fields.title;
    if (description === (path.description ?? "")) delete fields.description;
    if (goal === (path.goal ?? "")) delete fields.goal;
  }
  return fields;
}
const titleLimit = 100;
const descriptionLimit = 500;
const saveErrors = {
  unknown: "We could not confirm your save. Retry to check the same changes.",
  conflict:
    "Your paths or bookmarks have changed. Reload and review them before editing again.",
  invalid: "Check the path details and selected materials, then try again.",
};
const errorMessages = new Map(Object.entries(saveErrors));
function classifyFailure(cause: unknown): keyof typeof saveErrors {
  if (cause instanceof RequestError) {
    if (cause.status === 400) return "invalid";
    if ([409, 404].includes(cause.status)) return "conflict";
  }
  return "unknown";
}

// eslint-disable-next-line complexity, max-lines-per-function
export default function PersonalPathEditor({
  path,
  bookmarks,
  privateRequest,
  titles = {},
  icons,
  collectionRevision,
  onSaved,
  onCancel,
}: Readonly<{
  path?: PersonalPath;
  bookmarks: Bookmark[];
  privateRequest: LearnerRequest;
  collectionRevision?: number;
  icons?: Record<string, string | null | undefined>;
  titles?: Record<string, string>;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}>) {
  const operation = useRef<PathInput | null>(null);
  const [goal, setGoal] = useState(path?.goal ?? "");
  const source = (id: string) => {
    if (path?.items.some((item) => item.materialId === id)) return "existing";
    if (bookmarks.some((item) => item.materialId === id)) return "bookmarks";
    return "library";
  };
  const formId = useId();
  const [title, setTitle] = useState(path?.title ?? "");
  const titleInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    titleInput.current?.focus();
  }, []);
  const [description, setDescription] = useState(path?.description ?? "");
  const [ids, setIds] = useState(() =>
    path
      ? [...path.items]
          .sort((a, b) => a.position - b.position)
          .map((item) => item.materialId ?? item.material?.id ?? "")
          .filter(Boolean)
      : [],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<keyof typeof saveErrors | null>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const locked = pending || error === "conflict" || error === "unknown";
  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);
  const [itemsChanged, setItemsChanged] = useState(false);
  const [pickedTitles, setPickedTitles] = useState<Map<string, string>>(
    () => new Map(),
  );
  const titleMap = new Map([
    ...Object.entries(titles).filter(([, title]) => title),
    ...pickedTitles,
  ]);
  function move(index: number, direction: number) {
    setItemsChanged(true);
    setIds((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) {
        return current;
      }
      // eslint-disable-next-line security/detect-object-injection
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  function draft(): PathInput {
    return {
      ...pathText(path, title, description, goal),
      operationId: crypto.randomUUID(),
      collectionRevision,
      revision: path?.revision,
      ...(!path || itemsChanged
        ? {
            items: ids.map((materialId, position) => ({
              materialId,
              source: source(materialId),
              position,
            })),
          }
        : {}),
    };
  }
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || error === "conflict") return;
    setPending(true);
    setError(null);
    try {
      // A lost response may be a committed write. Replay the exact receipt input.
      operation.current ??= draft();
      await savePath(privateRequest, operation.current, path?.id);
      await onSaved();
    } catch (cause) {
      const failure = classifyFailure(cause);
      if (failure === "invalid") operation.current = null;
      setError(failure);
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      className="account-editor"
      data-saving={pending}
      data-reconcile={locked}
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <h3>{path ? "Edit path" : "Create path"}</h3>
      {error ? (
        <p role="alert" ref={alert} tabIndex={-1}>
          {errorMessages.get(error)}
        </p>
      ) : null}
      <fieldset disabled={locked} className="path-draft">
        <label>
          Title{" "}
          <input
            ref={titleInput}
            required
            maxLength={titleLimit}
            aria-describedby={`${formId}-title-count`}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
        </label>
        <p className="learner-field-count" id={`${formId}-title-count`}>
          {title.length} / {titleLimit} characters
        </p>
        <label>
          Description{" "}
          <textarea
            maxLength={descriptionLimit}
            aria-describedby={`${formId}-description-count`}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
            }}
          />
        </label>
        <p className="learner-field-count" id={`${formId}-description-count`}>
          {description.length} / {descriptionLimit.toLocaleString("en-US")}{" "}
          characters
        </p>
        <label>
          What’s your goal with this path? (optional)
          <textarea
            value={goal}
            maxLength={250}
            onChange={(event) => {
              setGoal(event.target.value);
            }}
          />
        </label>
        <p className="learner-field-count">{goal.length} / 250 characters</p>
        <fieldset>
          <legend>Materials in this path</legend>
          {!ids.length ? <p>No materials added yet.</p> : null}
          <ol className="path-editor-items">
            {ids.map((id, index) => {
              const label =
                titleMap.get(id) ??
                path?.items.find(
                  (item) => (item.materialId ?? item.material?.id) === id,
                )?.material?.title ??
                `Material ${id}`;
              return (
                <li key={id}>
                  <span>{label}</span>
                  <div className="path-editor-tools">
                    <button
                      type="button"
                      aria-label={`Move ${label} up`}
                      title="Move up"
                      disabled={index === 0}
                      onClick={() => {
                        move(index, -1);
                      }}
                    >
                      <ArrowUp aria-hidden="true" size={18} />
                    </button>{" "}
                    <button
                      type="button"
                      aria-label={`Move ${label} down`}
                      title="Move down"
                      disabled={index === ids.length - 1}
                      onClick={() => {
                        move(index, 1);
                      }}
                    >
                      <ArrowDown aria-hidden="true" size={18} />
                    </button>{" "}
                    <button
                      type="button"
                      aria-label={`Remove ${label}`}
                      title="Remove material"
                      onClick={() => {
                        setItemsChanged(true);
                        setIds(ids.filter((value) => value !== id));
                      }}
                    >
                      <X aria-hidden="true" size={18} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </fieldset>
        {ids.length >= 1000 ? (
          <p>A path can have up to 1,000 steps.</p>
        ) : (
          <PathMaterialPicker
            icons={icons}
            bookmarks={bookmarks}
            titles={titleMap}
            selected={ids}
            onAdd={({ id, title: materialTitle }) => {
              setItemsChanged(true);
              setPickedTitles((current) =>
                new Map(current).set(id, materialTitle),
              );
              setIds((current) =>
                current.includes(id) ? current : [...current, id],
              );
            }}
          />
        )}
      </fieldset>
      <div className="learner-actions">
        <button
          className="button button--gold"
          type="submit"
          disabled={
            pending ||
            error === "conflict" ||
            !title.trim() ||
            ((!path || itemsChanged) && !ids.length)
          }
        >
          {error === "unknown" ? "Retry save" : "Save path"}
        </button>{" "}
        <button
          className="button button--secondary"
          type="button"
          disabled={pending}
          onClick={
            error === "conflict" || error === "unknown"
              ? () => {
                  void onSaved();
                }
              : onCancel
          }
        >
          {error === "conflict" || error === "unknown"
            ? "Reload and review"
            : "Cancel"}
        </button>
      </div>
    </form>
  );
}
