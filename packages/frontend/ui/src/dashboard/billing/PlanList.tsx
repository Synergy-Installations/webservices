import { Check } from "lucide-react";
import {
  type BillingInterval,
  INTERVALS,
  type Plan,
  priceOf,
  priceText,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import {
  GIGABYTE,
  ROOM_KEYS,
  type Room,
  roomText,
} from "@com.synergy/frontend-backend-dashboard/billing/rooms";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { ActionButton } from "../offers/fields";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";

/** „bis zu 3 Personen“ */
const UP_TO: Record<Room, (amount: string, isOne: boolean) => string> = {
  users: (amount, isOne) =>
    isOne ? "bis zu 1 Person" : `bis zu ${amount} Personen`,
  projects: (amount, isOne) =>
    isOne ? "bis zu 1 laufendes Projekt" : `bis zu ${amount} laufende Projekte`,
  storage: (amount) => `bis zu ${amount} Speicher`,
  questionnaires: (amount, isOne) =>
    isOne ? "bis zu 1 Fragebogen" : `bis zu ${amount} Fragebögen`,
  assistant: (amount) => `Assistent bis ${amount} im Monat`,
};

/** „bis zu 5 GB Speicher“, for each limit of a plan. */
const limitTexts = ({ limits }: Plan): string[] => [
  ...ROOM_KEYS.flatMap((room) => {
    const most = limits[room];
    if (most === null) return [];
    const amount = roomText(room, room === "storage" ? most * GIGABYTE : most);
    return [UP_TO[room](amount, most === 1)];
  }),
  ...(limits.ownDomain ? ["Eigene Internetadresse"] : []),
  ...(limits.singleSignOn ? ["Anmeldung über die eigene Firma"] : []),
];

/** What can be chosen, next to each other. */
export const PlanList = ({
  plans,
  interval,
  currentId,
  chosenId,
  onChoose,
}: {
  plans: readonly Plan[];
  interval: BillingInterval;
  currentId: string | null;
  chosenId: string | null;
  onChoose: (plan: Plan) => void;
}) => {
  const t = useT();
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {plans.map((plan) => {
        const price = priceOf(plan, { interval, persons: 0 });
        const perPerson = priceOf(plan, { interval, persons: 1 })?.personCents;
        const isCurrent = plan.id === currentId;
        return (
          <li
            key={plan.id}
            className={`flex flex-col rounded-xl border p-4 ${
              plan.id === chosenId
                ? "border-cyan-700 ring-1 ring-cyan-700"
                : "border-gray-200"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="min-w-0 break-words font-semibold text-gray-900">
                {plan.name}
              </h3>
              {isCurrent && (
                <StatusBadge tone="info">{t("Ihr Paket")}</StatusBadge>
              )}
            </div>
            {plan.description && (
              <p className="mt-1 text-sm text-gray-600">{plan.description}</p>
            )}
            <p className="mt-3 text-lg font-semibold text-gray-900">
              {price
                ? price.netCents
                  ? t(priceText(price.netCents, interval))
                  : t("Kostenlos")
                : t(`${INTERVALS[interval].name} nicht zu haben`)}
            </p>
            {price && price.netCents > 0 && (
              <p className="text-sm text-gray-600">{t("ohne Umsatzsteuer")}</p>
            )}
            <ul className="mt-3 flex flex-col gap-1.5 text-sm text-gray-800">
              {[...plan.points, ...limitTexts(plan)].map((point) => (
                <li key={point} className="flex gap-2">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 break-words">{t(point)}</span>
                </li>
              ))}
              {perPerson !== undefined && plan.limits.users !== null && (
                <li className="pl-6 text-gray-600">
                  {t(`Jede weitere Person ${priceText(perPerson, interval)}`)}
                </li>
              )}
            </ul>
            {price && (
              <div className="mt-auto pt-4">
                <ActionButton className="w-full" onClick={() => onChoose(plan)}>
                  {t(isCurrent ? "Personen oder Zeitraum ändern" : "Auswählen")}
                  <span className="sr-only">: {plan.name}</span>
                </ActionButton>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default PlanList;
