"use client";

import { useEffect, useId, useState } from "react";
import type { GatewayMaterialPage } from "@/lib/gateway/types";
import { catalogPlainText } from "@/features/training-library/presentation";
import TopicIcon from "@/features/training-library/TopicIcon";
import type { Bookmark } from "./api";

interface MaterialChoice {
  iconKey?: string | null;
  id: string;
  title: string;
}
type CatalogResults =
  | { page: number; search: string; items: MaterialChoice[]; more: boolean }
  | { page: number; search: string; error: true };

async function loadCatalog(
  page: number,
  term: string,
  signal: AbortSignal,
): Promise<CatalogResults> {
  try {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: "6",
      sort: "title",
    });
    if (term) query.set("term", term);
    const response = await fetch(`/api/v1/materials?${query}`, {
      credentials: "omit",
      signal,
    });
    if (!response.ok) throw new Error("Catalog unavailable");
    const data = (await response.json()) as GatewayMaterialPage;
    return {
      page,
      search: term,
      more: page < data.totalPages,
      items: data.items.map(({ id, title, iconKey }) => ({
        iconKey,
        id,
        title: catalogPlainText(title) || "Untitled material",
      })),
    };
  } catch {
    return { page, search: term, error: true };
  }
}

function MaterialChoices({
  choices,
  selected,
  onAdd,
}: Readonly<{
  choices?: MaterialChoice[];
  selected: string[];
  onAdd: (material: MaterialChoice) => void;
}>) {
  if (!choices) return <p role="status">Loading materials...</p>;
  if (!choices.length) return <p role="status">No matching materials.</p>;
  return (
    <div className="pilot-grid">
      {choices.map((material) => (
        <article className="pilot-card" key={material.id}>
          <TopicIcon iconKey={material.iconKey} />
          <h4>{material.title}</h4>
          <button
            type="button"
            disabled={selected.includes(material.id)}
            className="text-link"
            aria-label={`Add ${material.title} to path`}
            onClick={() => {
              onAdd(material);
            }}
          >
            {selected.includes(material.id)
              ? `Step ${String(selected.indexOf(material.id) + 1)}`
              : "Add to path"}
          </button>
        </article>
      ))}
    </div>
  );
}

// eslint-disable-next-line complexity, max-lines-per-function -- Keep the source, search, and pagination controls together.
export default function PathMaterialPicker({
  bookmarks,
  icons,
  titles,
  selected,
  onAdd,
}: Readonly<{
  icons?: Record<string, string | null | undefined>;
  bookmarks: Bookmark[];
  titles: Map<string, string>;
  selected: string[];
  onAdd: (material: MaterialChoice) => void;
}>) {
  const id = useId();
  const [source, setSource] = useState(
    bookmarks.length ? "bookmarks" : "library",
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [attempt, retry] = useState(0);
  const [results, setResults] = useState<CatalogResults>();
  const term = search.trim();
  const current =
    results?.search === term && results.page === page ? results : undefined;
  useEffect(() => {
    if (source !== "library") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadCatalog(page, term, controller.signal).then((result) => {
        if (!controller.signal.aborted) setResults(result);
        return undefined;
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [source, page, term, attempt]);

  const catalog = current && "items" in current ? current : undefined;
  const choices =
    source === "bookmarks"
      ? bookmarks
          .map(({ materialId }) => ({
            id: materialId,
            iconKey: Object.entries(icons ?? {}).find(
              ([key]) => key === materialId,
            )?.[1],
            title: titles.get(materialId) ?? `Material ${materialId}`,
          }))
          .filter(({ title }) =>
            title.toLowerCase().includes(term.toLowerCase()),
          )
      : catalog?.items;

  const more =
    source === "library" ? catalog?.more : (choices?.length ?? 0) > page * 6;
  return (
    <fieldset className="path-picker">
      <legend>Add materials</legend>
      <div className="path-picker__filters">
        <label htmlFor={`${id}-search`}>
          Find a material
          <input
            id={`${id}-search`}
            type="search"
            maxLength={100}
            value={search}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label htmlFor={`${id}-source`}>
          Look in
          <select
            id={`${id}-source`}
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setPage(1);
            }}
          >
            <option value="library">Training Library</option>
            <option value="bookmarks">My bookmarks</option>
          </select>
        </label>
      </div>
      {source === "library" && current && "error" in current ? (
        <p role="status">
          The library could not be loaded.{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setResults(undefined);
              retry(attempt + 1);
            }}
          >
            Try again
          </button>
        </p>
      ) : (
        <MaterialChoices
          choices={
            source === "bookmarks"
              ? choices?.slice((page - 1) * 6, page * 6)
              : choices
          }
          selected={selected}
          onAdd={onAdd}
        />
      )}
      {page > 1 || more ? (
        <div className="learner-actions" aria-label="Material search pages">
          <button
            className="button button--secondary"
            type="button"
            disabled={page === 1}
            onClick={() => {
              setPage(page - 1);
            }}
          >
            Previous
          </button>
          <button
            className="button button--secondary"
            type="button"
            disabled={
              source === "library"
                ? !catalog?.more
                : (choices?.length ?? 0) <= page * 6
            }
            onClick={() => {
              setPage(page + 1);
            }}
          >
            Next
          </button>
        </div>
      ) : null}
    </fieldset>
  );
}
