import TopicIcon from "@/features/training-library/TopicIcon";
import Link from "next/link";
import { materialOpenEvent } from "@/features/analytics/events";
import type { CatalogMaterial } from "@/lib/gateway/types";
import { catalogPlainText, resourceTypeSummary } from "./presentation";
import { materialDetailsHref } from "./navigation";
import SaveMaterialButton from "@/features/my-learning/SaveMaterialButton";

interface MaterialCardProps {
  material: CatalogMaterial;
  compact?: boolean;
  returnTo?: string;
  headingLevel?: 2 | 3;
}

function formatDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(date);
}

function truncate(value: string | null | undefined, length: number) {
  const clean = (value ?? "").replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length).trim()}…` : clean;
}

function metadata(material: CatalogMaterial) {
  const meta = [
    formatDate(material.date),
    material.series,
    material.systems[0],
    material.instructors.length
      ? `Instructor: ${material.instructors.join(", ")}`
      : null,
  ].filter(Boolean);
  return meta.join(" | ") || "SDSC training material";
}

function headingTag(compact: boolean, headingLevel?: 2 | 3) {
  if (headingLevel === 2) return "h2";
  if (headingLevel === 3) return "h3";
  return compact ? "h3" : "h2";
}

export default function MaterialCard({
  material,
  compact = false,
  returnTo,
  headingLevel,
}: Readonly<MaterialCardProps>) {
  const Heading = headingTag(compact, headingLevel);
  const href = materialDetailsHref(material.id, returnTo);
  const tracking = materialOpenEvent(material.id);
  const cardClassName = compact
    ? "material-card material-card--compact"
    : "material-card";
  const title = catalogPlainText(material.title) || "Untitled material";
  const summary = truncate(
    catalogPlainText(material.summary ?? material.description) ||
      "No summary available.",
    compact ? 112 : 180,
  );

  return (
    <article className={cardClassName}>
      <SaveMaterialButton
        materialId={material.id}
        materialTitle={title}
        placement="card"
      />
      <div className="material-card__body">
        <TopicIcon iconKey={material.iconKey} />
        <div className="material-card__meta">{metadata(material)}</div>
        <Heading>
          <Link href={href} {...tracking}>
            {title}
          </Link>
        </Heading>
        <p>{summary}</p>
        <div className="tag-row" role="group" aria-label="Topics and tools">
          {[...material.topics, ...material.tools]
            .slice(0, compact ? 2 : 3)
            .map((item) => (
              <span className="tag" key={`${material.id}-${item}`}>
                {item}
              </span>
            ))}
        </div>
      </div>
      <div className="material-card__footer">
        <span>{resourceTypeSummary(material.resources)}</span>
        <Link className="text-link" href={href} {...tracking}>
          View material <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}
