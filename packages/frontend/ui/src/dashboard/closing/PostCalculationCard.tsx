import { Calculator } from "lucide-react";
import type { ClosingView } from "@com.synergy/frontend-backend-dashboard/api/closing";
import { formatQuantity } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import type { CostRow } from "@com.synergy/frontend-backend-dashboard/closing/postCalculation";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Hint } from "../offers/fields";
import { Card } from "../shared/page/Card";

const cell = (
  row: CostRow,
  quantity: number | null,
  cents: number | null
): string =>
  [
    quantity !== null && row.key !== "material"
      ? `${formatQuantity(quantity)} ${row.unit}`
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
  const { rows, priceCents, costCents, plannedCents, restCents, restPercent } =
    calculation;
  const sources = Array.from(new Set(rows.flatMap((row) => row.sources)));
  return (
    <Card title="Nachkalkulation, nur fürs Büro" icon={Calculator}>
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.key} className="py-2.5 text-sm">
            <p className="font-medium text-gray-900">
              {row.label}
              {row.assumed && (
                <span className="font-normal text-gray-600"> (Annahme)</span>
              )}
            </p>
            <dl className="mt-0.5 grid grid-cols-2 gap-x-4 text-gray-900">
              <div>
                <dt className="text-gray-600">Geplant</dt>
                <dd>{cell(row, row.planned, row.plannedCents)}</dd>
              </div>
              <div>
                <dt className="text-gray-600">Tatsächlich</dt>
                <dd>{cell(row, row.actual, row.actualCents)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      <dl className="mt-1 space-y-1 border-t border-gray-200 pt-3 text-sm text-gray-900">
        {(
          [
            ["Preis netto", formatCents(priceCents)],
            ["Kosten geplant", formatCents(plannedCents)],
            ["Kosten tatsächlich", formatCents(costCents)],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-gray-600">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 text-base font-semibold">
          <dt>Es bleiben</dt>
          <dd className={restCents < 0 ? "text-red-700" : ""}>
            {formatCents(restCents)}
            {restPercent !== null &&
              ` (${restPercent.toLocaleString("de-AT")} %)`}
          </dd>
        </div>
      </dl>
      {calculation.missing.length > 0 && (
        <div className="mt-3">
          <Hint title="Noch nicht vollständig">
            Es fehlt: {calculation.missing.join(", ")}.
          </Hint>
        </div>
      )}
      {sources.length > 0 && (
        <details className="mt-3 text-sm text-gray-600">
          <summary className="flex min-h-[44px] cursor-pointer items-center">
            Woher die Preise kommen
          </summary>
          <ul className="ml-5 list-disc">
            {sources.map((source) => (
              <li key={source}>{source}</li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
};

export default PostCalculationCard;
