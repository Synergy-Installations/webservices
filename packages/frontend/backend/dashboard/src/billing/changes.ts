/** How changes read in the Änderungsprotokoll. Pure. */
import { featureDefinition, isFeatureKey } from "../platform/features";
import {
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
} from "../platform/companyRules";
import { formatCents } from "../platform/money";
import {
  type BillingInterval,
  INTERVALS,
  type PlanInput,
  priceText,
} from "./plans";
import { ROOM_KEYS, ROOMS } from "./rooms";

export interface Change {
  key: string;
  before: string | null;
  after: string | null;
}

const onlyChanged = (changes: readonly Change[]): Change[] =>
  changes.filter(({ before, after }) => before !== after);

const money = (cents: number | null) =>
  cents === null ? "–" : formatCents(cents);
const yes = (value: boolean) => (value ? "Ja" : "Nein");

const PLAN_TEXTS: Record<string, (plan: PlanInput) => string> = {
  Name: ({ name }) => name,
  Beschreibung: ({ description }) => description || "–",
  Punkte: ({ points }) => points.join(" · ") || "–",
  "Preis im Monat": ({ monthCents }) => money(monthCents),
  "Preis im Jahr": ({ yearCents }) => money(yearCents),
  "Weitere Person im Monat": ({ personMonthCents }) => money(personMonthCents),
  "Weitere Person im Jahr": ({ personYearCents }) => money(personYearCents),
  "Tage Probezeit": ({ trialDays }) => String(trialDays),
  ...Object.fromEntries(
    ROOM_KEYS.map((room) => [
      `Grenze ${ROOMS[room]}`,
      ({ limits }: PlanInput) =>
        limits[room] === null ? "ohne Grenze" : String(limits[room]),
    ])
  ),
  "Eigene Internetadresse": ({ limits }) => yes(limits.ownDomain),
  "Anmeldung über die eigene Firma": ({ limits }) => yes(limits.singleSignOn),
  Funktionen: ({ features }) =>
    features === null
      ? "alle"
      : features
          .map((key) => (isFeatureKey(key) ? featureDefinition(key).name : key))
          .join(", ") || "keine",
  Für: ({ kinds }) =>
    kinds.map((kind: NewCompanyKind) => NEW_COMPANY_KINDS[kind]).join(", "),
  Sichtbar: ({ visible }) => yes(visible),
  Reihenfolge: ({ order }) => String(order),
};

export const planChanges = (
  before: PlanInput | null,
  after: PlanInput
): Change[] =>
  onlyChanged(
    Object.entries(PLAN_TEXTS).map(([key, text]) => ({
      key,
      before: before && text(before),
      after: text(after),
    }))
  );

/** „Klein, 2 weitere Personen, 100,00 € im Monat“ */
export const agreementText = (value: {
  planName: string;
  persons: number;
  netCents: number;
  interval: BillingInterval;
}): string =>
  [
    value.planName,
    ...(value.persons
      ? [
          value.persons === 1
            ? "1 weitere Person"
            : `${value.persons} weitere Personen`,
        ]
      : []),
    value.netCents ? priceText(value.netCents, value.interval) : "kostenlos",
    ...(value.netCents ? [] : [INTERVALS[value.interval].name.toLowerCase()]),
  ].join(", ");
