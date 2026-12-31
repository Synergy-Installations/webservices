import {
  formatText,
  type TextValues,
} from "@com.synergy/frontend-backend-dashboard/builder/textFormat";
import { useT } from "../shared/language/useT";

/** Where the text stands on the paper, with what is around it as grey bars. */
export const PaperPreview = ({
  company,
  title,
  body,
  values,
  place,
  around,
}: {
  company: string;
  title: string;
  body: string;
  values: TextValues;
  place: "top" | "bottom" | "foot";
  /** What stands there in any case. */
  around: string;
}) => {
  const t = useT();
  const own = formatText(body, values);
  const text = own.length ? (
    <div
      className={`space-y-2 rounded border border-cyan-200 bg-cyan-50 p-2 [&_ul]:list-disc [&_ul]:!pl-4 ${
        place === "foot" ? "text-[11px] text-gray-600" : "text-xs text-gray-900"
      }`}
    >
      {own.map(({ html }, index) => (
        // Escaped by formatText; only bold, lists and line breaks are HTML.
        <div key={index} dangerouslySetInnerHTML={{ __html: html }} />
      ))}
    </div>
  ) : (
    <p className="rounded border border-dashed border-gray-300 p-2 text-xs text-gray-500">
      {t("Hier steht nichts.")}
    </p>
  );
  return (
    <div className="space-y-3 rounded border border-gray-200 bg-white p-4 shadow-sm">
      <p className="border-b border-cyan-400 pb-2 text-xs font-semibold text-gray-900">
        {company}
      </p>
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      {place === "top" && text}
      <div className="space-y-1.5 rounded bg-gray-100 p-2 text-xs text-gray-600">
        <div className="h-1.5 w-full rounded bg-gray-200" />
        <div className="h-1.5 w-4/5 rounded bg-gray-200" />
        <div className="h-1.5 w-3/5 rounded bg-gray-200" />
        <p>{around}</p>
      </div>
      {place !== "top" && text}
    </div>
  );
};

export default PaperPreview;
