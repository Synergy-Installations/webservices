import { Calculator } from "lucide-react";
import type { ClosingView } from "@com.synergy/frontend-backend-dashboard/api/closing";
import { formatQuantity } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import type { CostRow } from "@com.synergy/frontend-backend-dashboard/closing/postCalculation";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Hint } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { useT } from "../shared/language/useT";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";

const cell = (
  row: CostRow,
  quantity: number | null,
  cents: number | null,
  t: Translate
): string =>
  [
    quantity !== null && row.key !== "material"
      ? `${formatQuantity(quantity)} ${t(row.unit)}`
      : "",
    cents !== null ? formatCents(cents) : "",
  ]
    .filter(Boolean)
    .join(" · ") || "–";

/** „Nachkalkulation“: what the project cost against its price. */
export const PostCalculationCard = ({
  calculation,
}: {
  calculation: NonNullable<NonNullable<ClosingView["prices"]>["calculation"]>;
}) => {
  const t = useT();
  const { rows, priceCents, costCents, plannedCents, restCents, restPercent } =
    calculation;
  const sources = Array.from(new Set(rows.flatMap((row) => row.sources)));
  return (
    <Card title={t("Nachkalkulation, nur fürs Büro")} icon={Calculator}>
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.key} className="py-2.5 text-sm">
            <p className="font-medium text-gray-900">
              {t(row.label)}
              {row.assumed && (
                <span className="font-normal text-gray-600">
                  {" "}
                  {t("(Annahme)")}
                </span>
              )}
            </p>
            <dl className="mt-0.5 grid grid-cols-2 gap-x-4 text-gray-900">
              <div>
                <dt className="text-gray-600">{t("Geplant")}</dt>
                <dd>{cell(row, row.planned, row.plannedCents, t)}</dd>
              </div>
              <div>
                <dt className="text-gray-600">{t("Tatsächlich")}</dt>
                <dd>{cell(row, row.actual, row.actualCents, t)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      <dl className="mt-1 space-y-1 border-t border-gray-200 pt-3 text-sm text-gray-900">
        {(
          [
            [t("Preis netto"), formatCents(priceCents)],
            [t("Kosten geplant"), formatCents(plannedCents)],
            [t("Kosten tatsächlich"), formatCents(costCents)],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-gray-600">{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 text-base font-semibold">
          <dt>{t("Es bleiben")}</dt>
          <dd className={restCents < 0 ? "text-red-700" : ""}>
            {formatCents(restCents)}
            {restPercent !== null &&
              ` (${restPercent.toLocaleString("de-AT")} %)`}
          </dd>
        </div>
      </dl>
      {calculation.missing.length > 0 && (
        <div className="mt-3">
          <Hint title={t("Noch nicht vollständig")}>
            {t(
              `Es fehlt: ${calculation.missing.map((words) => t(words)).join(", ")}.`
            )}
          </Hint>
        </div>
      )}
      {sources.length > 0 && (
        <details className="mt-3 text-sm text-gray-600">
          <summary className="flex min-h-[44px] cursor-pointer items-center">
            {t("Woher die Preise kommen")}
          </summary>
          <ul className="ml-5 list-disc">
            {sources.map((source) => (
              <li key={source}>{t(source)}</li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
};

export default PostCalculationCard;
