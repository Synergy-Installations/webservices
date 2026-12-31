import { type HomeTile, tileRows } from "./homeTiles";
import { useT } from "../shared/language/useT";

/** The start page in small: which tile stands where. */
export const HomePreview = ({ tiles }: { tiles: readonly HomeTile[] }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      {tileRows(tiles).map((row) => (
        <div key={row[0].key} className="flex gap-2">
          {row.map(({ key, label, size }) => (
            <div
              key={key}
              className={`min-w-0 flex-1 break-words rounded-lg border border-gray-200 bg-white p-2 text-xs font-medium text-gray-800 shadow-sm ${
                size === "wide" ? "min-h-[4rem]" : "min-h-[3rem]"
              }`}
            >
              {t(label)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

export default HomePreview;
