/**
 * What an Anfrage and its PV-Plan already say, as a start for the
 * calculation. Pure. Only what is written there; the rest stays empty.
 */
import type { RoofType } from "../material/groups";
import { activeAreas, sizeOf } from "../pvConfigurator/energy";
import { customerTypeOf, PvPlan } from "../pvConfigurator/plan";
import { extractSubmitFields } from "../scheduling/submitFields";
import { manualCustomerName, manualEntryOf } from "../submits/manualSubmit";
import { configuratorPayloadsOf } from "../submits/submitSources";
import { normalizeLabel, submitScopeOf } from "../templates/templateMatching";
import { CalculationInput, EMPTY_CALCULATION } from "./calculation";

/** What a Submit has to bring along. */
export const PREFILL_FIELDS = "title data manual emailAddress source services";

/** Answers of „Dachtyp“ in the Fragebogen. */
const ROOF_ANSWERS: Record<string, RoofType> = {
  trapez: "trapezoid",
  falz: "standingSeam",
  flachdach: "flat",
  ziegel: "tile",
  faserplatten: "corrugated",
  prefa: "shingle",
  fassade: "facade",
};

const ROOF_COVERINGS: Partial<Record<string, RoofType>> = {
  tiles: "tile",
  trapezoid: "trapezoid",
  seam: "standingSeam",
  corrugated: "corrugated",
};

export interface FunnelForm {
  uid?: string;
  title?: string;
  selected?: {
    selectedOptions?: unknown;
    /** The same as everybody knows them, see forms/coreFields.ts. */
    knownOptions?: unknown;
    selectedValue?: unknown;
    inputValue?: unknown;
  };
}

export function formsOf(data: unknown): FunnelForm[] {
  const values = (value: unknown): unknown[] =>
    value instanceof Map
      ? Array.from(value.values())
      : value && typeof value === "object"
        ? Object.values(value)
        : [];
  return values(data).flatMap(
    (question) =>
      values((question as { form?: unknown } | null)?.form) as FunnelForm[]
  );
}

/** A whole number typed with or without thousands separators. */
function countOf(data: unknown, uid: string): number | null {
  const selected = formsOf(data).find((form) => form?.uid === uid)?.selected;
  for (const value of [selected?.selectedValue, selected?.inputValue]) {
    const digits =
      typeof value === "number"
        ? String(Math.round(value))
        : typeof value === "string" && /^[\d.\s]+$/.test(value.trim())
          ? value.replace(/\D/g, "")
          : "";
    if (Number(digits) > 0) return Number(digits);
  }
  return null;
}

/** Only if all answers mean the same roof. */
function roofOf(submit: { data?: unknown }): RoofType | null {
  const picked = formsOf(submit.data)
    .filter((form) => form?.uid?.startsWith("interested-products-dachtyp"))
    .flatMap((form) => {
      const known = form.selected?.knownOptions;
      const options =
        Array.isArray(known) && known.length
          ? known
          : form.selected?.selectedOptions;
      return Array.isArray(options) ? options : [];
    });
  const roofs = new Set(
    picked.map((option) => ROOF_ANSWERS[normalizeLabel(option)] ?? null)
  );
  return roofs.size === 1 ? (Array.from(roofs)[0] ?? null) : null;
}

export const planOf = (submit: { data?: unknown }): PvPlan | null =>
  configuratorPayloadsOf(submit.data).flatMap((item) =>
    item.kind === "pv" ? [item.payload] : []
  )[0] ?? null;

function fromPlan(plan: PvPlan): Partial<CalculationInput> {
  const areas = activeAreas(plan);
  const roofs = new Set(
    areas.map(({ mount, covering }): RoofType | null =>
      mount === "flat"
        ? "flat"
        : mount === "facade"
          ? "facade"
          : ((covering && ROOF_COVERINGS[covering]) ?? null)
    )
  );
  const kwp = Math.round(sizeOf(plan).kwp * 100) / 100;
  const modules = areas.reduce(
    (sum, area) => sum + (area.mode === "modules" ? area.moduleCount : 0),
    0
  );
  return {
    customerType: customerTypeOf(plan),
    kwp: kwp || null,
    // The number is only known if every roof was planned with modules.
    modules:
      modules && areas.every((area) => area.mode === "modules")
        ? modules
        : null,
    roofType: roofs.size === 1 ? (Array.from(roofs)[0] ?? null) : null,
  };
}

/** The calculation to start with. */
export function prefillCalculation(submit: {
  data?: unknown;
  manual?: unknown;
  emailAddress?: string | null;
  title?: string | null;
}): CalculationInput {
  const { handover, components } = submitScopeOf(submit);
  const plan = planOf(submit);
  const planned: Partial<CalculationInput> = plan ? fromPlan(plan) : {};
  const { kWp } = extractSubmitFields(submit);
  return {
    ...EMPTY_CALCULATION,
    handover,
    components,
    customerType: planned.customerType ?? "private",
    // What was typed in the Fragebogen counts before what was planned.
    kwp: kWp || planned.kwp || null,
    modules:
      countOf(submit.data, "interested-products-paneele-count") ??
      planned.modules ??
      null,
    roofType: roofOf(submit) ?? planned.roofType ?? null,
    electrical: handover === "ac",
    // Without components it is only work.
    variant: components.length || !handover ? "complete" : "labourOnly",
  };
}

/** Name and address for the paper, one per line. */
export function recipientOf(submit: {
  data?: unknown;
  manual?: unknown;
  title?: string | null;
}): string {
  const { customerName, address } = extractSubmitFields(submit);
  // Without a name `extractSubmitFields` gives the title of the project.
  const name =
    customerName === (submit.title ?? "").trim() && !hasName(submit)
      ? ""
      : customerName;
  return [name, ...address.split(/\r?\n|,\s*/)]
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

const hasName = (submit: { data?: unknown; manual?: unknown }): boolean =>
  !!manualCustomerName(submit) ||
  formsOf(submit.data).some(
    (form) =>
      form?.uid === "submit-form-name" &&
      typeof form.selected?.inputValue === "string" &&
      !!form.selected.inputValue.trim()
  );

/** What the office noted when it entered the Anfrage by hand. */
export const noteOf = (submit: unknown): string =>
  manualEntryOf(submit as Parameters<typeof manualEntryOf>[0])?.note?.trim() ??
  "";
