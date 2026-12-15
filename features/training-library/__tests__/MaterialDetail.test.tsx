import { render, screen } from "@testing-library/react";
import type { CatalogMaterial } from "@/lib/gateway/types";
import MaterialDetail, { rankRelatedMaterials } from "../MaterialDetail";
import { normalizeMaterial } from "../api";

it("scores shared series IDs once, below a shared topic, without matching unrelated records", () => {
  const base = {
    id: "a",
    title: "A",
    description: null,
    eventEditions: [],
    topics: [{ id: "t", name: "GPU" }],
    tools: [],
    systems: [],
    instructors: [],
    resources: [],
    seriesIds: ["s1", "s2"],
  };
  const source = normalizeMaterial(base);
  const sameSeries = normalizeMaterial({ ...base, id: "b", topics: [] });
  const sameTopic = normalizeMaterial({
    ...base,
    id: "c",
    seriesIds: undefined,
  });
  const unrelated = normalizeMaterial({
    ...base,
    id: "d",
    topics: [],
    seriesIds: ["s3"],
  });
  expect(
    rankRelatedMaterials(source, [source, unrelated, sameSeries, sameTopic]),
  ).toEqual([sameTopic, sameSeries]);
});

it("renders a useful resource label instead of malformed repository badge markup", () => {
  const material: CatalogMaterial = {
    id: "summer-institute-2021",
    title: "SDSC Summer Institute 2021",
    description: "Materials and slides from the Summer Institute.",
    topics: [],
    tools: [],
    systems: [],
    instructors: [],
    resources: [
      {
        id: "repository-2021",
        type: "repository",
        title:
          '<a rel="license" href="http://creativecommons.org/licenses/by-nc-sa/4.0/" <img alt="Creative Commons License" / </a',
        url: "https://github.com/sdsc/sdsc-summer-institute-2021",
      },
    ],
  };

  const { container } = render(
    <MaterialDetail material={material} relatedMaterials={[]} />,
  );

  expect(
    screen.getByRole("link", { name: /Source repository/ }),
  ).toHaveAttribute("href", material.resources[0].url);
  expect(container.textContent).not.toMatch(/<a rel=|<img|Snapshot v2/);
});
