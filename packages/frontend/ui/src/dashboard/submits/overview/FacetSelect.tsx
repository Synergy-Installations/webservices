import type { ServiceFacetGroup } from "../submitFilters";
import { useT } from "../../shared/language/useT";

/** Fields of the row with search and filters. */
export const inputClassName =
  "h-10 rounded-lg border border-synergy-light-grey bg-white text-sm text-gray-700 shadow-sm focus:border-synergy-light-blue focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30";

/** One filter of the overview, with how often each value occurs. */
export const FacetSelect = ({
  label,
  all,
  gone,
  facets,
  value,
  onChange,
}: {
  label: string;
  /** Without this filter. */
  all: string;
  /** For a chosen value that no Anfrage has any more. */
  gone: string;
  facets: readonly ServiceFacetGroup[];
  /** "all" or the key of a value. */
  value: string;
  onChange: (value: string) => void;
}) => {
  const t = useT();
  if (!facets.length && value === "all") return null;
  const isKnown = facets.some((group) =>
    group.options.some((option) => option.key === value)
  );
  return (
    <label className="flex min-w-0 max-w-full items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClassName} max-w-full py-0 pl-3 pr-8 ${
          value === "all"
            ? ""
            : "border-synergy-light-blue ring-1 ring-synergy-light-blue"
        }`}
      >
        <option value="all">{all}</option>
        {value !== "all" && !isKnown && <option value={value}>{gone}</option>}
        {facets.map((group) => (
          <optgroup key={group.group} label={t(group.group)}>
            {group.options.map((option) => (
              <option key={option.key} value={option.key}>
                {t(option.label)} ({option.count})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
};

export default FacetSelect;
