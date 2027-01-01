/**
 * Angebot gegen Leistung: the accepted offer line by line against what was
 * really done — pure. Where both differ, the office decides whether the
 * invoice follows the offer or the work, and writes down why.
 *
 * Against the offer count:
 * - Material and Kleinmaterial: what the material list calls „Verbaut“;
 * - a single line in hours or km: the working time and the km written down;
 * - everything else (kWp, pauschal): as offered, nobody measures it;
 * - Zusatzleistungen and material that is in no line: new.
 */
import { OFFER_GROUPS, OfferGroup, Unit, UNITS } from "../material/groups";
import { asWritten, type Translate } from "../language/translate";
import type { MaterialLine } from "../material/billOfMaterials";
import { installedQuantity, MaterialStatus } from "../material/materialStatus";
import { ExtraService } from "../orders/extraServices";
import { formatDay, isObject, readText } from "../platform/inputs";
import { sumCents, timesCents } from "../platform/money";
import type { Provenance } from "../platform/provenance";
import type { OfferLine } from "../offers/lines";

export const COMPARISON_STATES = {
  same: "Gleich",
  more: "Mehr",
  less: "Weniger",
  new: "Neu",
  omitted: "Entfallen",
  unknown: "Nicht eingetragen",
} as const;
export type ComparisonState = keyof typeof COMPARISON_STATES;

export type ComparisonGroup = OfferGroup | "extra";
export const COMPARISON_GROUPS: Record<ComparisonGroup, string> = {
  ...OFFER_GROUPS,
  extra: "Zusatzleistungen",
};

export interface ComparisonRow {
  /** „offer:<line>“, „material:<line>“ or „extra:<id>“. */
  key: string;
  group: ComparisonGroup;
  name: string;
  detail: string;
  unit: Unit;
  /** 0: not in the offer. */
  offered: number;
  /** null: nobody wrote it down. */
  actual: number | null;
  state: ComparisonState;
  /** Price for the customer, for one unit; null: there is none yet. */
  unitCents: number | null;
  price: Provenance | null;
  /** Something to know before deciding, in a sentence. */
  note: string;
  /** Has to be done before it can be charged; null: nothing. */
  blocked: string | null;
}

/** Invoice what was done, or what the offer says. */
export type ComparisonChoice = "actual" | "offered";

export interface ComparisonDecision {
  key: string;
  choice: ComparisonChoice;
  reason: string;
  /** What the decision was about; if it changes, it has to be made again. */
  basis: string;
  by: string;
  at: Date | string;
}

const DIGITS = 3;
const rounded = (value: number): number => Number(value.toFixed(DIGITS));

function stateOf(offered: number, actual: number | null): ComparisonState {
  if (actual === null) return "unknown";
  if (actual === offered) return "same";
  if (offered === 0) return "new";
  if (actual === 0) return "omitted";
  return actual > offered ? "more" : "less";
}

export interface PerformedWork {
  material: readonly (MaterialLine & MaterialStatus & { _id: string })[];
  services: readonly ExtraService[];
  /** Working time without Zusatzleistungen; null: none was written down. */
  hours: number | null;
  km: number | null;
}

const sameText = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** „Kleinmaterial“ of the Wärmepumpe is not that of the Wallbox. */
const isSameService = (
  a: { service?: string },
  b: { service?: string }
): boolean => (a.service ?? "") === (b.service ?? "");

export function compareWithOffer(
  lines: readonly OfferLine[],
  work: PerformedWork
): ComparisonRow[] {
  const left = [...work.material];
  /** The line of the material list an offer line became, each once. */
  const take = (line: OfferLine) => {
    const name = line.type || line.description;
    const fits = [
      (other: (typeof left)[number]) =>
        !!line.articleId && other.articleId === line.articleId,
      (other: (typeof left)[number]) => sameText(other.name, name),
    ];
    for (const fit of fits) {
      // The same quantity first: an article may stand in the offer twice.
      const found = left
        .filter((other) => other.unit === line.unit && fit(other))
        .sort(
          (a, b) =>
            Number(isSameService(b, line)) - Number(isSameService(a, line)) ||
            Number(b.quantity === line.quantity) -
              Number(a.quantity === line.quantity)
        )[0];
      if (found) return left.splice(left.indexOf(found), 1)[0];
    }
    return undefined;
  };
  const counted = lines.filter((line) => !line.optional);
  const isOnlyOne = (unit: Unit) =>
    counted.filter((line) => line.unit === unit).length === 1;

  const row = (
    line: OfferLine,
    offered: number,
    actual: number | null,
    note: string
  ): ComparisonRow => ({
    key: `offer:${line.id}`,
    group: line.group,
    name: line.description,
    detail: line.type,
    unit: line.unit,
    offered,
    actual: actual === null ? null : rounded(actual),
    state: stateOf(offered, actual === null ? null : rounded(actual)),
    unitCents: line.unitCents,
    price: line.price,
    note,
    blocked: null,
  });

  const rows = counted.map((line) => {
    if (line.group === "material" || line.group === "smallParts") {
      const found = take(line);
      return row(
        line,
        line.quantity,
        found ? installedQuantity(found) : null,
        found
          ? found.state === "installed"
            ? ""
            : "In der Materialliste steht es noch nicht auf „Verbaut“."
          : "Steht nicht in der Materialliste."
      );
    }
    if (line.unit === "hour" && isOnlyOne("hour") && work.hours !== null) {
      return row(line, line.quantity, work.hours, "Laut „Vor Ort“.");
    }
    if (line.unit === "km" && isOnlyOne("km") && work.km !== null) {
      return row(line, line.quantity, work.km, "Laut „Vor Ort“.");
    }
    return row(line, line.quantity, line.quantity, "");
  });

  // „Auf Wunsch“ was not part of the price, but the price is known.
  for (const line of lines.filter(({ optional }) => optional)) {
    const found = take(line);
    const actual = found ? installedQuantity(found) : null;
    if (actual) {
      rows.push(row(line, 0, actual, "War im Angebot als „auf Wunsch“."));
    }
  }

  for (const line of left) {
    const actual = installedQuantity(line);
    if (!actual) continue;
    // More of something that is in the offer, noted as a line of its own.
    const rowWhere = (isFit: (offered: OfferLine) => boolean) =>
      rows.findIndex(
        (entry) =>
          entry.actual !== null &&
          entry.unit === line.unit &&
          lines.some(
            (offered) =>
              entry.key === `offer:${offered.id}` &&
              isFit(offered) &&
              ((!!offered.articleId && offered.articleId === line.articleId) ||
                sameText(offered.type || offered.description, line.name))
          )
      );
    const own = rowWhere((offered) => isSameService(offered, line));
    const index = own >= 0 ? own : rowWhere(() => true);
    if (index >= 0) {
      const sum = rounded((rows[index].actual ?? 0) + actual);
      rows[index] = {
        ...rows[index],
        actual: sum,
        state: stateOf(rows[index].offered, sum),
      };
      continue;
    }
    rows.push({
      key: `material:${line._id}`,
      group: "material",
      name: line.name,
      detail: "",
      unit: line.unit,
      offered: 0,
      actual,
      state: "new",
      unitCents: null,
      price: null,
      note: "Nicht im Angebot. Den Preis tragen Sie in der Rechnung ein.",
      blocked: null,
    });
  }

  const services = [...work.services].sort((a, b) =>
    a.day.localeCompare(b.day)
  );
  for (const service of services) {
    const isChecked = service.state === "checked";
    rows.push({
      key: `extra:${service._id}`,
      group: "extra",
      name: service.what,
      detail: `vom ${formatDay(service.day)}`,
      unit: "flat",
      offered: 0,
      actual: 1,
      state: "new",
      unitCents: service.price?.cents ?? null,
      price: service.price
        ? {
            source: service.price.source,
            assumed: service.price.assumed,
            asOf: service.price.asOf,
          }
        : null,
      note: service.confirmed ? "Vom Kunden bestätigt." : "",
      blocked: isChecked ? null : "Zuerst unter „Vor Ort“ prüfen.",
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* Decisions                                                            */
/* ------------------------------------------------------------------ */

export const DECISION_LIMITS = { reason: 300, rows: 500 } as const;

/** What a decision is about; another quantity or price makes it void. */
export const basisOf = ({
  offered,
  actual,
  unitCents,
}: Pick<ComparisonRow, "offered" | "actual" | "unitCents">): string =>
  [offered, actual ?? "?", unitCents ?? "?"].join("|");

export const needsDecision = ({
  state,
}: Pick<ComparisonRow, "state">): boolean => state !== "same";

/** The decision that still holds for this row. */
export const decisionFor = (
  row: ComparisonRow,
  decisions: readonly ComparisonDecision[]
): ComparisonDecision | null => {
  const found = decisions.find(({ key }) => key === row.key);
  return found && needsDecision(row) && found.basis === basisOf(row)
    ? found
    : null;
};

export interface DecidedRow extends ComparisonRow {
  decision: Pick<ComparisonDecision, "choice" | "reason"> | null;
  /** There was one, but the numbers have changed since. */
  isOutdated: boolean;
  /** What goes into the invoice; null: not decided yet. */
  billed: number | null;
}

/** The quantity a choice puts into the invoice. */
export const billedQuantity = (
  row: Pick<ComparisonRow, "offered" | "actual">,
  choice: ComparisonChoice
): number => (choice === "actual" ? (row.actual ?? 0) : row.offered);

export const withDecisions = (
  rows: readonly ComparisonRow[],
  decisions: readonly ComparisonDecision[]
): DecidedRow[] =>
  rows.map((row) => {
    const decision = decisionFor(row, decisions);
    return {
      ...row,
      decision: decision && {
        choice: decision.choice,
        reason: decision.reason,
      },
      isOutdated:
        !decision &&
        needsDecision(row) &&
        decisions.some(({ key }) => key === row.key),
      billed: !needsDecision(row)
        ? row.offered
        : decision
          ? billedQuantity(row, decision.choice)
          : null,
    };
  });

export const undecided = (rows: readonly DecidedRow[]): DecidedRow[] =>
  rows.filter((row) => row.billed === null);

/** „verrechnen / nicht verrechnen“, said so that nobody has to think twice. */
export function choiceLabels(
  row: Pick<ComparisonRow, "offered" | "actual" | "state" | "unit">,
  t: Translate = asWritten
): Record<ComparisonChoice, string> {
  const amount = (quantity: number) =>
    `${quantity.toLocaleString("de-AT", { maximumFractionDigits: DIGITS })} ${t(UNITS[row.unit])}`;
  switch (row.state) {
    case "new":
      return { actual: t("Verrechnen"), offered: t("Nicht verrechnen") };
    case "omitted":
      return {
        actual: t("Nicht verrechnen"),
        offered: t(`Trotzdem ${amount(row.offered)} verrechnen`),
      };
    case "unknown":
      return {
        actual: t("Nicht verrechnen"),
        offered: t(`${amount(row.offered)} wie angeboten verrechnen`),
      };
    default:
      return {
        actual: t(`${amount(row.actual ?? 0)} verrechnen`),
        offered: t(`Wie angeboten: ${amount(row.offered)}`),
      };
  }
}

/** { decisions: [{ key, choice, reason }] } against the rows of now. */
export function parseDecisions(
  body: unknown,
  rows: readonly ComparisonRow[]
): { value: Omit<ComparisonDecision, "by" | "at">[] } | { error: string } {
  const input =
    isObject(body) && Array.isArray(body.decisions) ? body.decisions : [];
  if (!input.length) return { error: "Bitte zuerst eine Zeile auswählen." };
  if (input.length > DECISION_LIMITS.rows)
    return { error: "Das sind zu viele Zeilen." };
  const value: Omit<ComparisonDecision, "by" | "at">[] = [];
  for (const raw of input) {
    const entry = isObject(raw) ? raw : {};
    const row = rows.find(({ key }) => key === entry.key);
    if (!row || !needsDecision(row)) {
      return {
        error: "Diese Zeile hat sich geändert. Bitte die Seite neu laden.",
      };
    }
    if (entry.basis !== basisOf(row)) {
      return {
        error: `„${row.name}“ hat sich inzwischen geändert. Bitte die Seite neu laden.`,
      };
    }
    if (entry.choice !== "actual" && entry.choice !== "offered") {
      return { error: "Bitte „Verrechnen“ oder „Nicht verrechnen“ wählen." };
    }
    if (entry.choice === "actual" && row.blocked) {
      return { error: `„${row.name}“: ${row.blocked}` };
    }
    const reason = readText(entry.reason);
    if (!reason) return { error: "Bitte den Grund dazuschreiben." };
    if (reason.length > DECISION_LIMITS.reason) {
      return {
        error: `Der Grund darf höchstens ${DECISION_LIMITS.reason} Zeichen haben.`,
      };
    }
    value.push({
      key: row.key,
      choice: entry.choice,
      reason,
      basis: basisOf(row),
    });
  }
  return { value };
}

export interface ComparisonTotals {
  /** Net sum of the offer. */
  offeredCents: number;
  /** Net sum with all decisions; undecided rows count as offered. */
  billedCents: number;
  /** Rows that are charged and have no price yet. */
  withoutPrice: number;
  undecided: number;
}

export function comparisonTotals(
  rows: readonly DecidedRow[]
): ComparisonTotals {
  const net = (row: DecidedRow, quantity: number) =>
    row.unitCents === null ? 0 : timesCents(row.unitCents, quantity);
  return {
    offeredCents: sumCents(rows.map((row) => net(row, row.offered))),
    billedCents: sumCents(
      rows.map((row) => net(row, row.billed ?? row.offered))
    ),
    withoutPrice: rows.filter(
      (row) => (row.billed ?? 0) > 0 && row.unitCents === null
    ).length,
    undecided: undecided(rows).length,
  };
}
