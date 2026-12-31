import type { CSSProperties } from "react";
import {
  COLOR_FIELDS,
  type CompanyColors,
  colorProblem,
  lookVariables,
} from "@com.synergy/frontend-backend-dashboard/companies/look";
import { CompanyMark } from "../CompanyMark";
import { useT } from "../../shared/language/useT";

const usable = (field: keyof CompanyColors, colors: CompanyColors) =>
  colors[field] && !colorProblem(field, colors[field])
    ? colors[field]
    : COLOR_FIELDS[field].standard;

/** How the dashboard, an e-mail and a PDF would look with these choices. */
export const LookPreview = ({
  company,
  colors,
}: {
  company: { id: string; name: string; logo?: string };
  colors: CompanyColors;
}) => {
  const t = useT();
  return (
    <div
      role="img"
      aria-label={t("Vorschau mit Ihrem Logo und Ihren Farben")}
      // The same classes as everywhere, only with other colours inside.
      style={
        lookVariables({
          color: usable("color", colors),
          accentColor: usable("accentColor", colors),
        }) as CSSProperties
      }
      className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50"
    >
      <div className="flex items-center gap-2 border-b border-gray-200 bg-white px-3 py-2">
        <CompanyMark company={company} />
        <span className="truncate font-semibold text-gray-900">
          {company.name}
        </span>
      </div>
      <div className="p-3">
        <div className="rounded-lg border border-l-4 border-gray-200 border-l-synergy-light-blue bg-white p-3 text-sm">
          <p className="font-semibold text-gray-900">{t("Nächster Schritt")}</p>
          <p className="mt-1 text-gray-600">
            {t("Montage am Dienstag.")}{" "}
            <span className="font-medium text-cyan-700 underline underline-offset-2">
              {t("Alle Schritte")}
            </span>
          </p>
          <span className="mt-3 inline-flex min-h-[2.5rem] items-center rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white">
            {t("Termin bestätigen")}
          </span>
          <span className="ml-2 inline-flex items-center rounded-full bg-cyan-50 px-2.5 py-1 text-sm font-medium text-cyan-900">
            {t("Geplant")}
          </span>
        </div>
      </div>
    </div>
  );
};

export default LookPreview;
