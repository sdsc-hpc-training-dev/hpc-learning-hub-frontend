import TopicIcon from "@/features/training-library/TopicIcon";
import Link from "next/link";
import { resourceOpenEvent } from "@/features/analytics/events";
import InlineError from "@/components/ui/InlineError";
import type { CatalogMaterial } from "@/lib/gateway/types";
import MaterialCard from "./MaterialCard";
import ExpandableDescription from "./ExpandableDescription";
import MaterialTags from "./MaterialTags";
import { catalogPlainText, publicResourceTypeLabel } from "./presentation";
import { catalogReturnTo } from "./navigation";
import SaveMaterialButton from "@/features/my-learning/SaveMaterialButton";

interface MaterialDetailProps {
  material: CatalogMaterial;
  relatedMaterials: CatalogMaterial[];
  relatedMaterialsLoading?: boolean;
  relatedMaterialsError?: string;
  returnTo?: string;
}

function formatDate(value?: string | null) {
  if (!value) return "Not specified";
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Not specified"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(date);
}

function listOrFallback(items: string[]) {
  return items.length ? items.join(", ") : "Not specified";
}

function resourceLabel(type: string) {
  return publicResourceTypeLabel(type) ?? "Catalog material";
}

function relatedScore(material: CatalogMaterial, candidate: CatalogMaterial) {
  if (material.id === candidate.id) return -1;
  const sharedSeries =
    candidate.seriesIds?.length && material.seriesIds?.length
      ? candidate.seriesIds.some((id) => material.seriesIds?.includes(id))
      : candidate.series && candidate.series === material.series;

  return (
    candidate.topics.filter((item) => material.topics.includes(item)).length *
      3 +
    candidate.tools.filter((item) => material.tools.includes(item)).length * 2 +
    candidate.systems.filter((item) => material.systems.includes(item)).length *
      2 +
    (sharedSeries ? 2 : 0)
  );
}

export function rankRelatedMaterials(
  material: CatalogMaterial,
  candidates: CatalogMaterial[],
) {
  return candidates
    .map((candidate) => ({
      candidate,
      score: relatedScore(material, candidate),
    }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map(({ candidate }) => candidate);
}

// This page intentionally keeps its detail sections together for a single material view.
// eslint-disable-next-line complexity, max-lines-per-function
export default function MaterialDetail({
  material,
  relatedMaterials,
  relatedMaterialsLoading = false,
  relatedMaterialsError,
  returnTo,
}: Readonly<MaterialDetailProps>) {
  const resources = material.resources.filter((resource) => resource.url);
  const tags = [...material.topics, ...material.tools, ...material.systems];
  const related = rankRelatedMaterials(material, relatedMaterials);
  const title = catalogPlainText(material.title) || "Untitled material";
  const summary =
    catalogPlainText(material.summary ?? material.description) ||
    "No summary available.";

  return (
    <>
      <section className="material-hero">
        <div className="section-shell material-hero__layout">
          <div id="material-body">
            <Link
              className="text-link material-back-link"
              href={catalogReturnTo(returnTo)}
              aria-label="Go back to search results"
            >
              <span aria-hidden="true">←</span> Go back
            </Link>
            <span className="eyebrow">
              {material.series ?? "SDSC training material"}
            </span>
            <div className="material-title-row">
              <TopicIcon iconKey={material.iconKey} />
              <h1>{title}</h1>
              <SaveMaterialButton materialId={material.id} placement="detail" />
            </div>
            <ExpandableDescription text={summary} />
            <MaterialTags tags={tags} />
          </div>
          <aside className="material-facts" aria-label="Material details">
            <div className="fact-row">
              <strong>Date</strong>
              <span>{formatDate(material.date)}</span>
            </div>
            <div className="fact-row">
              <strong>Instructor</strong>
              <span>{listOrFallback(material.instructors)}</span>
            </div>
            <div className="fact-row">
              <strong>Systems</strong>
              <span>{listOrFallback(material.systems)}</span>
            </div>
            <div className="fact-row">
              <strong>Format</strong>
              <span>
                {resourceLabel(resources[0]?.type ?? "Catalog material")}
              </span>
            </div>
            <div className="fact-row">
              <strong>Freshness</strong>
              <span>Not assessed</span>
            </div>
          </aside>
        </div>
      </section>

      <section className="section" aria-labelledby="resources-heading">
        <div className="section-shell">
          <div className="section-heading section-heading--split">
            <div>
              <span className="eyebrow">Use the material</span>
              <h2 id="resources-heading">Available resources</h2>
            </div>
          </div>
          {resources.length ? (
            <div className="resource-list">
              {resources.map((resource) => (
                <a
                  className="resource-link"
                  href={resource.url ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  key={resource.id}
                  {...resourceOpenEvent(
                    material.id,
                    resource.id,
                    resource.type,
                  )}
                >
                  <span>
                    <strong>
                      {catalogPlainText(resource.title) ||
                        resourceLabel(resource.type)}
                    </strong>
                    <br />
                    <small>{resourceLabel(resource.type)}</small>
                  </span>
                  <span aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h2>No public resource link is available</h2>
              <p>This catalog record does not include a destination.</p>
            </div>
          )}
        </div>
      </section>

      <section
        className="section section--soft"
        aria-labelledby="related-heading"
      >
        <div className="section-shell">
          <div className="section-heading">
            <span className="eyebrow">Continue exploring</span>
            <h2 id="related-heading">Related materials</h2>
          </div>
          {relatedMaterialsError ? (
            <InlineError
              title="Recommendations are unavailable."
              message={relatedMaterialsError}
            />
          ) : null}
          {!relatedMaterialsError && relatedMaterialsLoading ? (
            <div className="loading-indicator" role="status" aria-live="polite">
              Loading recommended materials...
            </div>
          ) : null}
          {!relatedMaterialsError &&
          !relatedMaterialsLoading &&
          related.length > 0 ? (
            <div className="related-materials-grid">
              {related.map((candidate) => (
                <MaterialCard
                  key={candidate.id}
                  material={candidate}
                  compact
                  returnTo={returnTo}
                />
              ))}
            </div>
          ) : null}
          {!relatedMaterialsError &&
          !relatedMaterialsLoading &&
          related.length === 0 ? (
            <p>No related materials are available.</p>
          ) : null}
        </div>
      </section>

      <section className="section section--compact section--blue">
        <div className="section-shell material-canonical">
          <p>
            <strong>Canonical material ID:</strong> <span>{material.id}</span>
          </p>
          <Link
            className="text-link"
            href={
              material.systems[0]
                ? `/materials?system=${encodeURIComponent(material.systems[0])}`
                : "/materials"
            }
          >
            Return to related catalog results →
          </Link>
        </div>
      </section>
    </>
  );
}
