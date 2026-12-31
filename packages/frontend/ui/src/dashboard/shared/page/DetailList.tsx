import { useT } from "../language/useT";
/** One line of a DetailList. */
export interface DetailRow {
  key?: string;
  /** "" shows the value alone. */
  label: string;
  value: React.ReactNode;
}

/** Labels and values to read: side by side, below each other on a phone. */
export const DetailList = ({ rows }: { rows: readonly DetailRow[] }) => {
  const t = useT();
  return (
    <dl className="divide-y divide-gray-100">
      {rows.map((row, index) => (
        <div
          key={row.key ?? `${index}-${row.label}`}
          className="py-2.5 first:pt-0 last:pb-0 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4"
        >
          <dt className={row.label ? "text-sm text-gray-600" : "sr-only"}>
            {row.label || t("Antwort")}
          </dt>
          <dd
            className={`whitespace-pre-line break-words text-gray-900 ${
              row.label ? "" : "sm:col-span-2"
            }`}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
};

export default DetailList;
