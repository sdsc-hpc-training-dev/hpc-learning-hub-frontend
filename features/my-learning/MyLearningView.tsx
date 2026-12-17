"use client";
import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import { Pencil, Trash2, Star, Route, ListOrdered, Plus } from "lucide-react";
import { useSession } from "@/features/auth/SessionProvider";
import AccountPanel from "@/features/auth/AccountPanel";
import { catalogPlainText } from "@/features/training-library/presentation";
import TopicIcon from "@/features/training-library/TopicIcon";
import {
  deletePath,
  loadPaths,
  query,
  type Results,
  type PersonalPath,
} from "./api";
import PersonalPathEditor from "./PersonalPathEditor";
import LearnerProfilePanel from "./LearnerProfilePanel";
import { useLearnerProfile } from "./LearnerProfileProvider";
import DeletePathDialog from "./DeletePathDialog";
import Collection from "./Collection";

// Close while the triggering control is still in the document so native focus returns.
function openBuilder(node: HTMLDialogElement | null) {
  if (!node) return;
  if (!node.open) node.showModal();
  return () => {
    if (node.open) node.close();
  };
}

const tabs = [
  { name: "Bookmarks", key: "material", Icon: Star },
  { name: "Saved public paths", key: "publicPath", Icon: Route },
  { name: "My paths", key: "personal", Icon: ListOrdered },
] as const;

function Steps({
  path,
  detail,
}: Readonly<{ path: PersonalPath; detail: boolean }>) {
  return (
    <ol>
      {path.items.map(({ materialId, material, position }) => (
        <li key={position}>
          {material ? (
            <>
              <TopicIcon compact iconKey={material.iconKey} />{" "}
              <Link href={"/materials/" + encodeURIComponent(material.id)}>
                {catalogPlainText(material.title) || "View material"}
              </Link>
              {detail && <p>{catalogPlainText(material.description)}</p>}
            </>
          ) : (
            <span>Material {materialId} unavailable</span>
          )}
        </li>
      ))}
    </ol>
  );
}
// eslint-disable-next-line max-lines-per-function -- Keep the card and detail controls identical.
function Path({
  path,
  edit,
  remove,
  detail,
}: Readonly<{
  path: PersonalPath;
  edit: () => void;
  remove: () => void;
  detail: boolean;
}>) {
  const href = "/my-learning/paths/" + encodeURIComponent(path.id);
  const count = `${String(path.items.length)} step${path.items.length === 1 ? "" : "s"}`;
  return (
    <article className={detail ? "pilot-detail" : "pilot-card pilot-path"}>
      <div className="pilot-row">
        <strong>{count}</strong>
        <span>
          <button
            aria-label={"Edit " + path.title}
            title="Edit path"
            onClick={edit}
          >
            <Pencil aria-hidden size={18} />
          </button>
          <button
            aria-label={"Delete " + path.title}
            title="Delete path"
            onClick={remove}
          >
            <Trash2 color="#b91c1c" aria-hidden size={18} />
          </button>
        </span>
      </div>
      {detail ? (
        <h1>{path.title}</h1>
      ) : (
        <h3>
          <Link href={href}>{path.title}</Link>
        </h3>
      )}
      {path.description && <p>{path.description}</p>}
      {path.goal && (
        <p className="pilot-goal">
          <b>Goal:</b> {path.goal}
        </p>
      )}
      {detail ? (
        <Steps path={path} detail />
      ) : (
        <>
          <div className="pilot-row">
            <details>
              <summary>View {count}</summary>
              <Steps path={path} detail={false} />
            </details>
            <Link href={href}>View path →</Link>
          </div>
        </>
      )}
    </article>
  );
}

export default function MyLearningView({
  pathId,
}: Readonly<{ pathId?: string }>) {
  const { account, status, privateRequest } = useSession();
  const { profile } = useLearnerProfile();
  if (!account || !privateRequest)
    return <AccountPanel status={status} reason={null} />;
  if (!profile) return <LearnerProfilePanel key={account.id} />;
  return (
    <Visit
      key={account.id}
      pathId={pathId}
      setupComplete={profile.setupComplete}
      first={profile.displayName?.split(" ")[0]}
    />
  );
}
function Visit({
  pathId,
  setupComplete,
  first,
}: Readonly<{
  pathId?: string;
  setupComplete: boolean;
  first?: string;
}>) {
  // Saving the required contact fields unlocks access, but does not end this first visit.
  const [setup] = useState(!setupComplete);
  return setup ? (
    <LearnerProfilePanel />
  ) : (
    <Workspace key={pathId ?? "home"} pathId={pathId} first={first} />
  );
}

// eslint-disable-next-line complexity, max-lines-per-function -- Shared tab, editor and confirmation lifecycle with a single reload path.
function Workspace({
  pathId,
  first,
}: Readonly<{ pathId?: string; first?: string }>) {
  const { privateRequest: request, bookmarks, reloadBookmarks } = useSession();
  const [tab, open] = useState<number>(pathId ? 2 : 0);
  const [paths, setPaths] = useState<PersonalPath[]>();
  const [page, setPage] = useState<Results>();
  const [editing, edit] = useState<PersonalPath | "new">();
  const [deleting, remove] = useState<PersonalPath>();
  const [failed, fail] = useState(false);
  const [picker, setPicker] = useState<Results["items"]>([]);
  const refresh = useCallback(async () => {
    if (!request) return;
    try {
      const list = await loadPaths(request, pathId);
      const result = await query(request, "material", "saved", 1);
      setPaths(list);
      setPage(result);
      fail(false);
    } catch {
      fail(true);
    }
  }, [request, pathId]);
  useEffect(() => {
    if (location.hash === "#personal-paths") open(2);
    void refresh();
  }, [refresh]);
  const updated = useCallback(
    (result: Results) => {
      setPage(result);
      void reloadBookmarks().catch(() => undefined);
    },
    [reloadBookmarks],
  );
  if (!request) return null;
  async function start(path: PersonalPath | "new") {
    if (!request) return;
    try {
      const saved = await query(request, "material", "saved", 1);
      const items = [...saved.items];
      for (let i = 2; i <= Math.ceil(saved.total / 6); i++) {
        const next = await query(request, "material", "saved", i, {
          snapshot: saved.snapshot,
          revision: saved.revision,
        });
        items.push(...next.items);
      }
      setPicker(items.filter((i) => i.available));
      setPage(saved);
      edit(path);
      fail(false);
    } catch {
      fail(true);
    }
  }
  const current = tabs.at(tab) ?? tabs[0];
  const list = pathId ? paths?.filter((p) => p.id === pathId) : paths;
  return (
    <>
      {!pathId && (
        <section className="pilot-welcome">
          <div className="section-shell">
            <h1>My Learning</h1>
            <p>Welcome{first ? ", " + first : ""}!</p>
          </div>
        </section>
      )}
      <div className="section-shell pilot-workspace">
        {pathId ? (
          <Link href="/my-learning#personal-paths">← My paths</Link>
        ) : (
          <div className="pilot-row">
            <div role="tablist" aria-label="My Learning">
              {tabs.map(({ key, name, Icon }, i) => {
                const count =
                  Object.entries(page?.counts ?? {}).find(
                    ([k]) => k === key,
                  )?.[1] ?? 0;
                return (
                  <button
                    key={key}
                    id={"tab-" + key}
                    role="tab"
                    aria-selected={i === tab}
                    aria-controls="collection"
                    tabIndex={i === tab ? 0 : -1}
                    onKeyDown={(event) => {
                      const next = new Map(
                        Object.entries({
                          ArrowLeft: (i + 2) % 3,
                          ArrowRight: (i + 1) % 3,
                          Home: 0,
                          End: 2,
                        }),
                      ).get(event.key);
                      if (next !== undefined) {
                        event.preventDefault();
                        open(next);
                        document
                          .getElementById(
                            "tab-" + (tabs.at(next) ?? tabs[0]).key,
                          )
                          ?.focus();
                      }
                    }}
                    onClick={() => {
                      open(i);
                    }}
                  >
                    <Icon size={19} aria-hidden />
                    {name} <span>{count >= 10 ? "10+" : count}</span>
                  </button>
                );
              })}
            </div>
            <button
              className="button button--gold"
              onClick={() => void start("new")}
            >
              <Plus size={18} aria-hidden /> Create a path
            </button>
          </div>
        )}
        {failed && (
          <p role="alert">
            We couldn’t load My Learning.{" "}
            <button onClick={() => void refresh()}>Retry</button>
          </p>
        )}
        <div
          id="collection"
          role={pathId ? undefined : "tabpanel"}
          aria-labelledby={pathId ? undefined : "tab-" + current.key}
        >
          {current.key !== "personal" ? (
            <Collection
              kind={current.key}
              key={current.key}
              request={request}
              updated={updated}
            />
          ) : (
            <>
              {!pathId && (
                <>
                  <h2>Personal learning paths</h2>
                  <p>
                    A personal learning path is a sequence of training materials
                    you choose for a goal. Want to run your first job on
                    Expanse? Start with Linux basics, add a Slurm tutorial, then
                    try a hands-on exercise. You set the pace and can change the
                    order as you go.
                  </p>
                </>
              )}
              {list?.length === 0 && (
                <p>
                  {pathId
                    ? "This path is unavailable."
                    : "You haven’t created a path yet."}
                </p>
              )}
              <div className={pathId ? "" : "pilot-grid pilot-paths"}>
                {list?.map((path) => (
                  <Path
                    key={path.id}
                    path={path}
                    detail={!!pathId}
                    edit={() => void start(path)}
                    remove={() => {
                      remove(path);
                    }}
                  />
                ))}
              </div>
            </>
          )}
        </div>
        {editing && (
          <dialog
            className="pilot-builder"
            ref={openBuilder}
            onCancel={(event) => {
              const form = event.currentTarget.querySelector("form");
              if (form?.dataset.saving === "true") {
                event.preventDefault();
                return;
              }
              edit(undefined);
              if (form?.dataset.reconcile === "true") {
                open(2);
                void refresh();
                void reloadBookmarks().catch(() => undefined);
              }
            }}
          >
            <PersonalPathEditor
              privateRequest={request}
              path={editing === "new" ? undefined : editing}
              collectionRevision={page?.revision}
              bookmarks={picker.map(
                (row) =>
                  bookmarks.find((b) => b.materialId === row.id) ?? {
                    id: row.id,
                    materialId: row.id,
                    createdAt: "",
                  },
              )}
              titles={Object.fromEntries(
                picker.map((i) => [i.id, i.title ?? "Material"]),
              )}
              icons={Object.fromEntries(picker.map((i) => [i.id, i.iconKey]))}
              onSaved={async () => {
                edit(undefined);
                open(2);
                await refresh();
                await reloadBookmarks().catch(() => undefined);
              }}
              onCancel={() => {
                edit(undefined);
              }}
            />
          </dialog>
        )}
        {deleting && (
          <DeletePathDialog
            title={deleting.title}
            onCancel={() => {
              remove(undefined);
            }}
            onDelete={async () => {
              await deletePath(request, deleting.id, deleting.revision);
              remove(undefined);
              if (pathId) window.location.assign("/my-learning#personal-paths");
              else await refresh();
            }}
          />
        )}
      </div>
    </>
  );
}
