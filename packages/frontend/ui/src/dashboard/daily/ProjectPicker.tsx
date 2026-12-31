"use client";

import { textMatches } from "@com.synergy/frontend-backend-dashboard/platform/searchText";
import { useGetSubmitsQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { focusRing, inputClasses } from "../shared/page/classes";
import { getSubmitTitle } from "../submits/submitDisplay";
import { useT } from "../shared/language/useT";

const SHOWN = 8;

/** One Anfrage out of all, by typing a part of its name. */
export const ProjectPicker = ({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string | null;
  error?: string;
  onChange: (submitId: string | null) => void;
}) => {
  const t = useT();
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const { data, isLoading } = useGetSubmitsQuery();
  const projects = useMemo(
    () =>
      (Array.isArray(data?.data) ? (data.data as any[]) : [])
        // Those of other companies have tasks of their own.
        .filter((submit) => !submit.company)
        .map((submit) => {
          const { title, customer } = getSubmitTitle(submit, t);
          return {
            id: String(submit._id),
            title: [title, customer].filter(Boolean).join(" – "),
          };
        }),
    [data, t]
  );
  const chosen = value && projects.find((project) => project.id === value);
  const found = query.trim()
    ? projects
        .filter(({ title }) => textMatches(query, [title]))
        .slice(0, SHOWN)
    : [];
  const choose = (submitId: string | null) => {
    onChange(submitId);
    setQuery("");
    setActive(0);
  };

  if (value) {
    return (
      <div className="text-sm text-gray-900">
        <p className="mb-1">{label}</p>
        <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-gray-300 bg-gray-50 pl-3">
          <span className="min-w-0 break-words">
            {chosen ? chosen.title : t(isLoading ? "Wird geladen…" : "Anfrage")}
          </span>
          <button
            type="button"
            onClick={() => choose(null)}
            aria-label={t("Anfrage wegnehmen")}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {error && <p className="mt-1 text-red-700">{error}</p>}
      </div>
    );
  }
  return (
    <div className="relative text-sm text-gray-900">
      <label htmlFor={id} className="mb-1 block">
        {label}
      </label>
      <input
        id={id}
        type="search"
        role="combobox"
        autoComplete="off"
        placeholder={t("Name oder Ort eintippen")}
        aria-expanded={found.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={found[active] && `${id}-${found[active].id}`}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((at) =>
              Math.min(Math.max(at + step, 0), found.length - 1)
            );
          } else if (event.key === "Enter" && found[active]) {
            event.preventDefault();
            choose(found[active].id);
          } else if (event.key === "Escape" && query) {
            event.stopPropagation();
            setQuery("");
          }
        }}
        className={`${inputClasses} ${error ? "!border-red-600" : ""}`}
      />
      {query.trim() && (
        <ul
          role="listbox"
          id={`${id}-list`}
          aria-label={label}
          className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
        >
          {found.map((project, index) => (
            <li
              key={project.id}
              id={`${id}-${project.id}`}
              role="option"
              aria-selected={index === active}
              onMouseMove={() => setActive(index)}
              // Before the field loses the focus.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(project.id);
              }}
              className={`min-h-[44px] cursor-pointer break-words rounded-md px-2 py-2.5 ${
                index === active ? "bg-gray-100" : ""
              }`}
            >
              {project.title}
            </li>
          ))}
          {!found.length && (
            <li className="px-2 py-2.5 text-gray-600">
              {t(isLoading ? "Wird geladen…" : "Nichts gefunden.")}
            </li>
          )}
        </ul>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
};
