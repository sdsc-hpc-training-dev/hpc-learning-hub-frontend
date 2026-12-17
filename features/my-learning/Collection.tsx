"use client";
import { useState, useRef, useEffect, useLayoutEffect } from "react";
import Link from "next/link";
import { ArrowUp, Star, Route } from "lucide-react";
import { catalogPlainText } from "@/features/training-library/presentation";
import TopicIcon from "@/features/training-library/TopicIcon";
import type { LearnerRequest } from "@/features/auth/api";
import { query, setBookmark, type Results, type Row, type Kind } from "./api";

function Pager({
  results,
  size,
  go,
  label,
  savedCount,
}: Readonly<{
  savedCount?: number;
  results: Results;
  size: number;
  go: (page: number) => void;
  label: string;
}>) {
  const { range, total, page } = results;
  const last = Math.ceil(total / size);
  return (
    <nav className="pilot-actions" aria-label={label}>
      <span>
        {savedCount === undefined || savedCount === total
          ? [range[0], "–", range[1], " of ", total]
          : [savedCount, " saved"]}
      </span>
      {last > 1 && (
        <>
          <button
            disabled={page === 1}
            onClick={() => {
              go(page - 1);
            }}
          >
            Previous
          </button>
          <select
            aria-label={label + " page"}
            value={page}
            onChange={(e) => {
              go(Number(e.target.value));
            }}
          >
            {Array.from({ length: last }, (_, i) => (
              <option value={i + 1} key={i}>
                Page {i + 1}
              </option>
            ))}
          </select>
          <button
            disabled={page === last}
            onClick={() => {
              go(page + 1);
            }}
          >
            Next
          </button>
        </>
      )}
    </nav>
  );
}
const promotionMs = 680;
interface UndoSlot {
  index: number;
  row: Row;
}
function requireSameVersion(first: Results, next: Results) {
  if (first.snapshot !== next.snapshot || first.revision !== next.revision)
    throw new Error("Collection changed");
}
async function savedWindow(
  request: LearnerRequest,
  kind: Kind,
  page: number,
  slots: UndoSlot[],
  revision: number | null,
) {
  if (!slots.length) return query(request, kind, "saved", page);
  // An undo slot occupies a position, not a bookmark. Read only the one or
  // two server pages that intersect the visible six positions.
  const start = (page - 1) * 6;
  const offset = start - slots.filter((s) => s.index < start).length;
  const first = Math.floor(offset / 6) + 1;
  const saved = await query(request, kind, "saved", first);
  if (revision !== saved.revision) return query(request, kind, "saved", page);
  const rows = saved.items.slice(offset - (saved.page - 1) * 6);
  const here = slots.filter((s) => s.index >= start && s.index < start + 6);
  if (rows.length + here.length < 6 && saved.total > first * 6) {
    const next = await query(request, kind, "saved", first + 1, {
      revision: saved.revision,
      snapshot: saved.snapshot,
    });
    requireSameVersion(saved, next);
    rows.push(...next.items);
  }
  for (const slot of here) rows.splice(slot.index - start, 0, slot.row);
  return {
    ...saved,
    page,
    total: saved.total + slots.length,
    items: rows.slice(0, 6),
  };
}
async function suggestions(
  request: LearnerRequest,
  saved: Results,
  page: number,
) {
  const context = { snapshot: saved.snapshot, revision: saved.revision };
  const first = await query(request, "publicPath", "discover", 1, context);
  const limit = limitPage(page, first.total, 3);
  const items = first.items.slice();
  for (let p = 2; p <= limit; p++) {
    const next = await query(request, "publicPath", "discover", p, context);
    requireSameVersion(first, next);
    items.push(...next.items);
  }
  return { ...first, items };
}
function validatePages(
  saved: Results,
  other: Results,
  savedPage: number,
  page: number,
  material: boolean,
) {
  requireSameVersion(saved, other);
  const safeSaved = limitPage(savedPage, saved.total, 6);
  const safePage = limitPage(page, other.total, material ? 6 : 3);
  if (safeSaved !== savedPage || safePage !== page)
    return { saved: safeSaved, page: safePage };

  return null;
}
function discoverPage(
  request: LearnerRequest,
  kind: Kind,
  saved: Results,
  page: number,
  terms: string,
  include: boolean,
) {
  if (kind === "publicPath") return suggestions(request, saved, page);
  return query(request, kind, "discover", page, {
    terms,
    includeSaved: include,
    revision: saved.revision,
    snapshot: saved.snapshot,
  });
}
function PublicRange({
  items,
  total,
  page,
  go,
}: Readonly<{
  items: number;
  total: number;
  page: number;
  go: (page: number) => void;
}>) {
  if (!total) return null;
  return (
    <div className="pilot-actions">
      <span role="status">
        {items} of {total}
      </span>
      {page > 1 && (
        <button
          type="button"
          onClick={() => {
            go(page - 1);
          }}
        >
          Show fewer paths
        </button>
      )}
      {items < total && (
        <button
          type="button"
          onClick={() => {
            go(page + 1);
          }}
        >
          Show more paths
        </button>
      )}
    </div>
  );
}
function hint(id: string, delay: number, show: (id: string) => void) {
  const pending = setTimeout(() => {
    show(id);
  }, delay);
  const expire = setTimeout(() => {
    if (document.activeElement?.id !== "pilot-jump") show("");
  }, delay + 2500);
  return () => {
    clearTimeout(pending);
    clearTimeout(expire);
  };
}

function animate(node: HTMLElement, from: DOMRect) {
  const to = node.getBoundingClientRect();
  node.animate(
    [
      {
        transform: `translate(${String(from.left - to.left)}px,${String(from.top - to.top)}px)`,
      },
      { transform: "none" },
    ],
    { duration: promotionMs, easing: "cubic-bezier(.23,1,.32,1)" },
  );
}
function originBounds(button: HTMLButtonElement) {
  return (button.closest("article") ?? button).getBoundingClientRect();
}
function anchorGrid(cards: HTMLElement[], index: number, from: DOMRect) {
  const neighbor = cards.at(index);
  if (!neighbor) return;
  const drift = neighbor.getBoundingClientRect().top - from.top;
  if (Math.abs(drift) > 1) window.scrollBy({ top: drift, behavior: "instant" });
}
function shiftCards(cards: HTMLElement[], before: Map<string, DOMRect>) {
  for (const card of cards) {
    const prior = before.get(card.dataset.discover ?? "");
    if (prior) animate(card, prior);
  }
}
function focusNext(cards: HTMLElement[], index: number, root: HTMLElement) {
  const next =
    cards[Math.min(index, cards.length - 1)]?.querySelector("button") ?? root;
  next.focus({ preventScroll: true });
}
interface Intent {
  row: Row;
  discover: boolean;
  index: number;
  from: DOMRect;
}
function unavailable(pending: boolean, row: Row) {
  return pending || (!row.saved && !row.available);
}
function limitPage(requested: number, total: number, size: number) {
  return Math.min(requested, Math.max(1, Math.ceil(total / size)));
}
// eslint-disable-next-line complexity, max-lines-per-function -- Coordinate both grids with the same snapshot, revision and pending animation.
export default function Collection({
  request,
  kind,
  updated,
}: Readonly<{
  request: LearnerRequest;
  kind: Kind;
  updated: (page: Results) => void;
}>) {
  const [savedPage, savePage] = useState(1);
  const [page, go] = useState(1);
  const [terms, find] = useState("");
  const [include, includeSaved] = useState(false);
  const [attempt, refresh] = useState(0);
  const [results, setResults] = useState<{ saved: Results; other: Results }>();
  const [error, fail] = useState(false);
  const [reconciling, reconcile] = useState(false);
  const [busy, setBusy] = useState<string[]>([]);
  const writes = useRef<Intent[]>([]);
  const readVersion = useRef(0);
  const writing = useRef(false);
  const [uncertain, setUncertain] = useState(false);
  const [announcement, announce] = useState("");
  const [jump, show] = useState("");
  const removed = useRef<UndoSlot[]>([]);
  const localRevision = useRef<number | null>(null);
  const clear = useRef<() => void>(() => undefined);
  const panel = useRef<HTMLDivElement>(null);
  const old = useRef<Map<string, DOMRect>>(new Map());
  const promotion = useRef<{ id: string; index: number; from: DOMRect } | null>(
    null,
  );
  const material = kind === "material";
  const noun = material ? "material" : "public path";
  useEffect(
    () => () => {
      clear.current();
      writes.current = [];
      readVersion.current++;
    },
    [],
  );
  useEffect(() => {
    if (writing.current) return;
    const version = ++readVersion.current;
    const current = () => readVersion.current === version;
    const timer = setTimeout(
      () => {
        async function load() {
          const saved = await savedWindow(
            request,
            kind,
            savedPage,
            removed.current,
            localRevision.current,
          );
          if (!current()) return;
          if (saved.revision !== localRevision.current) removed.current = [];
          const other = await discoverPage(
            request,
            kind,
            saved,
            page,
            terms,
            include,
          );
          if (current()) {
            const safe = validatePages(saved, other, savedPage, page, material);
            if (safe) {
              savePage(safe.saved);
              go(safe.page);
              return;
            }
            setResults({ saved, other });
            updated(saved);
            fail(false);
            reconcile(false);
          }
        }
        void load().catch(() => {
          if (current()) {
            fail(true);
            reconcile(false);
            clear.current();
            show("");
            old.current.clear();
            promotion.current = null;
          }
        });
      },
      terms ? 160 : 0,
    );
    return () => {
      readVersion.current++;
      clearTimeout(timer);
    };
  }, [
    request,
    savedPage,
    kind,
    material,
    page,
    terms,
    include,
    attempt,
    updated,
  ]);
  function capturePositions() {
    old.current.clear();
    panel.current
      ?.querySelectorAll<HTMLElement>("[data-discover]")
      .forEach((node) =>
        old.current.set(
          node.dataset.discover ?? "",
          node.getBoundingClientRect(),
        ),
      );
  }

  useLayoutEffect(() => {
    const root = panel.current;
    const moved = promotion.current;
    if (!root || !moved || !results) return;
    promotion.current = null;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const cards = Array.from(
      root.querySelectorAll<HTMLElement>("[data-discover]"),
    );
    anchorGrid(cards, moved.index, moved.from);
    const target = document.getElementById("saved-" + moved.id);
    if (!reduce) {
      if (target) animate(target, moved.from);
      shiftCards(cards, old.current);
    }
    focusNext(cards, moved.index, root);
    if (target)
      clear.current = hint(moved.id, 250 + (reduce ? 0 : promotionMs), show);
  }, [results]);
  function confirmIntent({ row, discover, index, from }: Intent) {
    announce(`${row.saved ? "Removed" : "Bookmarked"}: ${row.title ?? noun}`);
    const slots = removed.current;
    if (!discover && row.saved) {
      slots.push({
        index: (savedPage - 1) * 6 + index,
        row: { ...row, saved: false },
      });
      slots.sort((a, b) => a.index - b.index);
    }
    if (!row.saved) {
      const undo = slots.find((slot) => slot.row.id === row.id);
      removed.current = slots
        .filter((slot) => slot !== undo)
        .map((slot) => ({
          ...slot,
          index: slot.index + Number(!undo || slot.index < undo.index),
        }));
      savePage(1);
      if (discover) {
        capturePositions();
        promotion.current = { id: row.id, index, from };
      }
    }
  }
  async function drain(revision: number) {
    writing.current = true;
    readVersion.current++;
    try {
      while (writes.current.length) {
        const intent = writes.current[0];
        const result = await setBookmark(
          request,
          kind,
          intent.row.id,
          !intent.row.saved,
          revision,
        );
        if (!panel.current) return;
        revision = result.revision;
        localRevision.current = revision;
        writes.current.shift();
        confirmIntent(intent);
        if (writes.current.length) promotion.current = null;
      }
    } catch {
      // A response may have been lost after commit. Never replay an uncertain write.
      writes.current = [];
      promotion.current = null;
      old.current.clear();
      setUncertain(true);
    } finally {
      writing.current = false;
      setBusy([]);
      reconcile(true);
      refresh((n) => n + 1);
    }
  }
  function toggle(
    row: Row,
    discover: boolean,
    index: number,
    button: HTMLButtonElement,
  ) {
    if (!results || reconciling || error || busy.includes(row.id)) return;
    clear.current();
    show("");
    setUncertain(false);
    writes.current.push({ row, discover, index, from: originBounds(button) });
    setBusy((ids) => [...ids, row.id]);
    if (!writing.current) void drain(results.saved.revision);
  }
  function blocked(row: Row) {
    return reconciling || error || busy.includes(row.id);
  }
  function card(row: Row, index: number, discover = false) {
    const title = catalogPlainText(row.title) || "Unavailable " + noun;
    const href =
      (material ? "/materials/" : "/learning-paths/") +
      encodeURIComponent(row.id);
    return (
      <article
        key={row.id}
        id={discover ? undefined : "saved-" + row.id}
        tabIndex={-1}
        data-discover={discover ? row.id : undefined}
        className="pilot-card"
      >
        <div className="pilot-row">
          {material ? (
            <TopicIcon iconKey={row.iconKey} />
          ) : (
            <strong>
              <Route size={18} aria-hidden /> Public path
            </strong>
          )}
          <button
            type="button"
            className="pilot-star"
            disabled={unavailable(blocked(row), row)}
            aria-pressed={row.saved}
            aria-label={"Bookmark: " + title}
            title={row.saved ? "Remove bookmark" : "Bookmark " + noun}
            onClick={(e) => {
              toggle(row, discover, index, e.currentTarget);
            }}
          >
            <Star
              size={21}
              fill={row.saved ? "currentColor" : "none"}
              aria-hidden
            />
          </button>
        </div>
        <h3>{title}</h3>
        <p>{catalogPlainText(row.description)}</p>
        {row.available ? (
          <Link href={href}>View {noun} →</Link>
        ) : (
          <span>Currently unavailable</span>
        )}
      </article>
    );
  }
  const saved = results?.saved,
    other = results?.other;

  return (
    <div ref={panel} tabIndex={-1}>
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {uncertain && !error && !reconciling && (
        <p role="alert">
          Some changes couldn’t be confirmed. Check the refreshed list before
          trying again.
        </p>
      )}
      {error && (
        <p role="alert">
          Couldn’t update this list.{" "}
          <button
            onClick={() => {
              refresh((n) => n + 1);
            }}
          >
            Reload
          </button>
        </p>
      )}
      <h2>{material ? "Bookmarked materials" : "Saved public paths"}</h2>
      {!material && <p>These are the original paths curated by SDSC.</p>}
      {saved && (
        <>
          {!saved.total && <p>No saved {noun}s yet.</p>}
          <div className="pilot-grid">
            {saved.items.map((row, i) => card(row, i))}
          </div>
          {saved.total > 6 && (
            <Pager
              results={saved}
              label="Saved"
              size={6}
              go={savePage}
              savedCount={
                material ? saved.counts.material : saved.counts.publicPath
              }
            />
          )}
        </>
      )}
      <h2>{material ? "More to explore" : "More public paths"}</h2>
      {material && (
        <div className="pilot-actions">
          <input
            type="search"
            aria-label="Search the Training Library"
            placeholder="Search the Training Library"
            value={terms}
            maxLength={250}
            onChange={(e) => {
              find(e.target.value);
              go(1);
            }}
          />
          <button
            onClick={() => {
              find("");
              go(1);
            }}
          >
            Clear
          </button>
          <label>
            <input
              type="checkbox"
              checked={include}
              onChange={(e) => {
                includeSaved(e.target.checked);
                go(1);
              }}
            />{" "}
            Include bookmarked materials
          </label>
        </div>
      )}
      {other ? (
        <>
          <div className="pilot-grid">
            {other.items.map((row, i) => card(row, i, true))}
          </div>
          {!other.total && <p>No matching {noun}s.</p>}
          {material ? (
            <Pager results={other} size={6} label="Discovery" go={go} />
          ) : (
            <PublicRange
              items={other.items.length}
              total={other.total}
              page={page}
              go={go}
            />
          )}
        </>
      ) : (
        !error && <p role="status">Loading...</p>
      )}
      {jump && (
        <a
          id="pilot-jump"
          className="pilot-jump"
          href={"#saved-" + jump}
          onBlur={() => {
            show("");
          }}
          onClick={(e) => {
            e.preventDefault();
            document.getElementById("saved-" + jump)?.focus();
            show("");
          }}
        >
          <ArrowUp aria-hidden /> Check your new bookmarked {noun}
        </a>
      )}
    </div>
  );
}
