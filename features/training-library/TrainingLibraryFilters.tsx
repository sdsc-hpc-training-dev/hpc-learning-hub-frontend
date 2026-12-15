"use client";

import type { FilterValues } from "./navigation";
export interface FilterOption {
  label: string;
  value: string;
}

export interface TrainingLibraryFiltersProps {
  options: {
    topics: FilterOption[];
    tools: FilterOption[];
    systems: FilterOption[];
    programs: FilterOption[];
    resourceTypes: FilterOption[];
  };
  values: FilterValues;
  onChange: (key: Exclude<keyof FilterValues, "query">, value: string) => void;
  onReset: () => void;
}

interface SelectControlProps {
  id: string;
  label: string;
  emptyLabel: string;
  emptyValue?: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
}

function SelectControl({
  id,
  label,
  emptyLabel,
  emptyValue = "",
  value,
  options,
  onChange,
}: Readonly<SelectControlProps>) {
  const controlClassName =
    "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-200";

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1 block text-sm font-semibold text-slate-700"
      >
        {label}
      </label>
      <select
        id={id}
        className={controlClassName}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value={emptyValue}>{emptyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function selectFilters(
  options: TrainingLibraryFiltersProps["options"],
  values: TrainingLibraryFiltersProps["values"],
) {
  return [
    {
      key: "topic",
      options: options.topics,
      value: values.topic,
      label: "Topic",
      emptyLabel: "All topics",
    },
    {
      key: "tool",
      options: options.tools,
      value: values.tool,
      label: "Tool",
      emptyLabel: "All tools",
    },
    {
      key: "system",
      options: options.systems,
      value: values.system,
      label: "SDSC system",
      emptyLabel: "All systems",
    },
    {
      key: "program",
      options: options.programs,
      value: values.program,
      label: "Program or series",
      emptyLabel: "All programs",
    },
    {
      key: "resource",
      options: options.resourceTypes,
      value: values.resource,
      label: "Available resource",
      emptyLabel: "All resource types",
    },
  ];
}

function CatalogSortControl({
  value,
  onChange,
}: Readonly<{
  value: string;
  onChange: (value: string) => void;
}>) {
  return (
    <SelectControl
      id="catalog-sort"
      label="Sort"
      emptyLabel="Recommended"
      emptyValue="recommended"
      value={value}
      options={[
        { label: "Title A-Z", value: "title" },
        { label: "Newest First", value: "date_desc" },
        { label: "Oldest First", value: "date_asc" },
      ]}
      onChange={onChange}
    />
  );
}

function CatalogDateControl({
  value,
  onChange,
}: Readonly<{
  value: string;
  onChange: (value: string) => void;
}>) {
  return (
    <div>
      <label
        htmlFor="catalog-date"
        className="mb-1 block text-sm font-semibold text-slate-700"
      >
        Date
      </label>
      <input
        id="catalog-date"
        type="date"
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-200"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </div>
  );
}

export default function TrainingLibraryFilters({
  options,
  values,
  onChange,
  onReset,
}: Readonly<TrainingLibraryFiltersProps>) {
  return (
    <aside
      aria-label="Training filters"
      className="w-full max-w-sm rounded-xl border border-slate-200 bg-slate-50 p-5 shadow-sm"
    >
      <div className="space-y-4">
        {selectFilters(options, values).map(
          ({
            key,
            options: filterOptions,
            value: filterValue,
            label,
            emptyLabel,
          }) => (
            <SelectControl
              key={key}
              id={`catalog-${key}`}
              label={label}
              emptyLabel={emptyLabel}
              value={filterValue}
              options={filterOptions}
              onChange={(value) => {
                onChange(key as Exclude<keyof FilterValues, "query">, value);
              }}
            />
          ),
        )}

        <CatalogDateControl
          value={values.date}
          onChange={(value) => {
            onChange("date", value);
          }}
        />

        <CatalogSortControl
          value={values.sort}
          onChange={(value) => {
            onChange("sort", value);
          }}
        />

        <button
          type="button"
          className="w-full rounded-md border border-sky-700 bg-white px-3 py-2 text-sm font-semibold text-sky-800 transition hover:bg-sky-50"
          onClick={onReset}
        >
          Reset filters
        </button>
      </div>
    </aside>
  );
}
