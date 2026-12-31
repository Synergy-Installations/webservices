"use client";

import {
  ALWAYS_THERE,
  type ListKey,
  LIST_LIMITS,
  type ListSetup,
  sortedEntries,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import { ArrowDown, ArrowUp } from "lucide-react";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { checkClasses } from "./formClasses";
import { useT } from "../shared/language/useT";

export interface ArrangeEntry {
  key: string;
  label: string;
  description?: string;
}

/** The keys after one entry changed places with its neighbour. */
export function movedKeys(
  keys: readonly string[],
  key: string,
  by: 1 | -1
): string[] {
  const next = [...keys];
  const from = next.indexOf(key);
  const to = from + by;
  if (from === -1 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** Order, names and what is shown of one list. */
export const ArrangeList = ({
  title,
  list,
  entries,
  setup,
  errors = {},
  canRename = true,
  onChange,
}: {
  title: string;
  list: ListKey;
  /** In the order of the program. */
  entries: readonly ArrangeEntry[];
  setup: ListSetup;
  /** By „list.key“. */
  errors?: Record<string, string | undefined>;
  canRename?: boolean;
  onChange: (setup: ListSetup) => void;
}) => {
  const t = useT();
  const sorted = sortedEntries(entries, setup.order);
  const keys = sorted.map(({ key }) => key);
  const move = (key: string, by: 1 | -1) =>
    onChange({
      ...setup,
      order: [
        ...movedKeys(keys, key, by),
        // Entries that are not shown here (another group) keep their place.
        ...setup.order.filter((other) => !keys.includes(other)),
      ],
    });
  return (
    <ul aria-label={title} className="flex flex-col gap-2">
      {sorted.map(({ key, label: german, description }, index) => {
        const label = t(german);
        const isFixed = ALWAYS_THERE[list].includes(key);
        const isShown = isFixed || !setup.hidden.includes(key);
        const error = errors[`${list}.${key}`];
        return (
          <li
            key={key}
            className="rounded-lg border border-gray-200 bg-white p-2 sm:p-3"
          >
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label={t(`${label} anzeigen`)}
                checked={isShown}
                disabled={isFixed}
                onChange={(event) =>
                  onChange({
                    ...setup,
                    hidden: event.target.checked
                      ? setup.hidden.filter((other) => other !== key)
                      : [...setup.hidden, key],
                  })
                }
                className={`${checkClasses} disabled:opacity-50`}
              />
              <span className="min-w-0 flex-1">
                {canRename ? (
                  <input
                    type="text"
                    aria-label={t(`Name für „${label}“`)}
                    maxLength={LIST_LIMITS.name}
                    placeholder={label}
                    value={setup.names[key] ?? ""}
                    onChange={(event) => {
                      const { [key]: _old, ...names } = setup.names;
                      onChange({
                        ...setup,
                        names: event.target.value
                          ? { ...names, [key]: event.target.value }
                          : names,
                      });
                    }}
                    className={`${inputClasses} placeholder:text-gray-700 ${
                      isShown ? "" : "opacity-60"
                    }`}
                  />
                ) : (
                  <span
                    className={`block font-medium ${
                      isShown ? "text-gray-900" : "text-gray-500 line-through"
                    }`}
                  >
                    {label}
                  </span>
                )}
              </span>
              <span className="flex shrink-0">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => move(key, -1)}
                  className={buttonClasses("quiet", "px-2.5")}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">{t(`${label} nach oben`)}</span>
                </button>
                <button
                  type="button"
                  disabled={index === sorted.length - 1}
                  onClick={() => move(key, 1)}
                  className={buttonClasses("quiet", "px-2.5")}
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">{t(`${label} nach unten`)}</span>
                </button>
              </span>
            </div>
            {(error || isFixed || description) && (
              <p
                className={`mt-1 pl-7 text-sm ${error ? "text-red-700" : "text-gray-600"}`}
              >
                {t(error) ||
                  [description, isFixed && t("Bleibt immer da.")]
                    .filter(Boolean)
                    .join(" ")}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default ArrangeList;
