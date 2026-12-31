import { LayoutGrid } from "lucide-react";
import { useT } from "../../shared/language/useT";

export interface StatusCardItem {
  key: string;
  label: string;
  color: string;
  count: number;
}

/**
 * The status tiles on top of the overview: "Alle" and one tile per status
 * (current step) with its number of Anfragen. A tile filters the list; the
 * chosen tile again shows all.
 */
export const StatusCards = ({
  items,
  total,
  selected,
  onSelect,
}: {
  items: StatusCardItem[];
  total: number;
  /** "all" or the key of the chosen status. */
  selected: string;
  onSelect: (key: string) => void;
}) => {
  const t = useT();
  return (
    <section aria-label={t("Anfragen nach Status")}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        <StatusTile
          label={t("Alle")}
          count={total}
          selected={selected === "all"}
          onClick={() => onSelect("all")}
        />
        {items.map((item) => (
          <StatusTile
            key={item.key}
            label={t(item.label)}
            color={item.color}
            count={item.count}
            selected={selected === item.key}
            onClick={() => onSelect(selected === item.key ? "all" : item.key)}
          />
        ))}
      </div>
    </section>
  );
};

const StatusTile = ({
  label,
  color,
  count,
  selected,
  onClick,
}: {
  label: string;
  /** Without a colour: the "Alle" tile. */
  color?: string;
  count: number;
  selected: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    className={`flex min-h-[5.5rem] flex-col justify-between rounded-xl border p-3 text-left shadow-sm transition focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 ${
      selected
        ? "border-cyan-700 bg-cyan-700 text-white"
        : "border-synergy-light-grey bg-white text-gray-900 hover:border-synergy-light-blue/50 hover:shadow-md"
    }`}
  >
    <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
      {color ? (
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/70"
          style={{ backgroundColor: color }}
        ></span>
      ) : (
        <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span className="truncate">{label}</span>
    </span>
    <span className="text-3xl font-bold tabular-nums">{count}</span>
  </button>
);

export default StatusCards;
