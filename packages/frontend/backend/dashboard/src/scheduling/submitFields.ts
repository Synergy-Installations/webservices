/**
 * Derive the scheduling-relevant fields from a funnel Submit. The funnel stores
 * answers in the flexible `data` map keyed by dynamic question ids; the stable
 * handle is each form's `uid`. This mirrors the `getSubmitFormInputValueByUid`
 * lookup used in SubmitList, generalised to the value shapes we need.
 *
 * Form uids (from the funnel questions config):
 *   submit-form-name                       → customer name  (text  → inputValue)
 *   submit-form-email / -telephone         → contact        (text)
 *   submit-form-textarea-address           → address        (textarea → inputValue)
 *   interested-products-range-2            → kWp            (range → rangeValue)
 *   interested-products-komponenten-cards  → components     (card  → selectedOptions[])
 *
 * An Anfrage entered by hand („Neue Anfrage“) has these in `submit.manual`
 * instead; they count where the answers are empty. Without a customer name
 * the project name stands in, because a Montagetermin needs one.
 */
import { manualContactValue, manualServices } from "../submits/manualSubmit";
import { extractRequirements, optionUid } from "./capabilities";
import type { WorkFacts } from "./duration";

interface FormSelected {
  inputValue?: string;
  // For a range form `selectedValue` is the actual value the user set (often a
  // locale-formatted string like "4,25"); `rangeValue` is the slider-thumb
  // position (a logarithmic projection on an exp scale — NOT the value). Always
  // read `selectedValue` for the real number.
  rangeValue?: number;
  selectedValue?: number | string;
  selectedOptions?: string[];
  selectedOptionsUid?: string[];
}

/**
 * Parse a possibly locale-formatted number ("4,25", "1.234,5", "1,234.5", 4.25)
 * into a plain number, or undefined if it isn't numeric. Handles both de-AT
 * (comma decimal, dot thousands) and en (dot decimal, comma thousands).
 */
function parseLocaleNumber(value: unknown): number | undefined {
  if (typeof value === "number")
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  let s = value.trim().replace(/[^\d.,-]/g, "");
  if (!s) return undefined;
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    // The right-most separator is the decimal one; strip the other (thousands).
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (hasComma) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

const KWP_UID = "interested-products-range-2";
const TILT_UID = "interested-products-range-dachneigung";
const HEIGHT_UID = "interested-products-range-height";
const ROOF_UID = "interested-products-dachtyp";
const COMPONENTS_UID = "interested-products-komponenten-cards";
const NAME_UID = "submit-form-name";
const EMAIL_UID = "submit-form-email";
const PHONE_UID = "submit-form-telephone";
const ADDRESS_UID = "submit-form-textarea-address";

/** The answered form whose uid matches, if any. */
function getFormByUid(
  submit: any,
  formUid: string
): { selected: FormSelected; options?: Record<string, any> } | undefined {
  const questions = Object.values(
    (submit?.data ?? {}) as Record<string, { form?: Record<string, any> }>
  );
  for (const question of questions) {
    const form = Object.values(
      (question?.form ?? {}) as Record<
        string,
        {
          uid?: string;
          selected?: FormSelected;
          options?: Record<string, any>;
        }
      >
    ).find((entry) => entry?.uid === formUid);
    if (form?.selected) return { ...form, selected: form.selected };
  }
  return undefined;
}

/** Return the `selected` payload of the form whose uid matches, if any. */
const getSelectedByUid = (
  submit: any,
  formUid: string
): FormSelected | undefined => getFormByUid(submit, formUid)?.selected;

/** The number in the answer with this uid, null if there is none. */
export function numberByUid(submit: any, formUid: string): number | null {
  const selected = getSelectedByUid(submit, formUid);
  return (
    parseLocaleNumber(selected?.selectedValue) ??
    parseLocaleNumber(selected?.inputValue) ??
    null
  );
}

const inputString = (s?: FormSelected): string => s?.inputValue?.trim() ?? "";

export interface SubmitFields {
  customerName: string;
  email: string;
  phone: string;
  address: string;
  /** 0 if the Anfrage names none, see `isPowerMissing`. */
  kWp: number;
  components: string[];
}

/** Nobody has entered the size yet: the duration is only a guess. */
export const isPowerMissing = (kWp: number | null | undefined): boolean =>
  !kWp || kWp <= 0;

export function extractSubmitFields(submit: any): SubmitFields {
  const kWp = numberByUid(submit, KWP_UID) ?? 0;

  const componentsSel = getSelectedByUid(submit, COMPONENTS_UID);
  const components = componentsSel?.selectedOptions?.length
    ? componentsSel.selectedOptions
    : manualServices(submit);
  const text = (uid: string) =>
    inputString(getSelectedByUid(submit, uid)) ||
    manualContactValue(submit, uid);

  return {
    customerName: text(NAME_UID) || (submit?.title ?? "").trim(),
    email:
      inputString(getSelectedByUid(submit, EMAIL_UID)) ||
      submit?.emailAddress ||
      "",
    phone: text(PHONE_UID),
    address: text(ADDRESS_UID),
    kWp: Number.isFinite(kWp) ? kWp : 0,
    components,
  };
}

/** What the answers say about the work on site (see duration.ts). */
export function extractWorkFacts(submit: any): WorkFacts {
  const number = (uid: string): number | null =>
    parseLocaleNumber(getSelectedByUid(submit, uid)?.selectedValue) ?? null;
  const roof = getFormByUid(submit, ROOF_UID);
  const selected = roof?.selected.selectedOptionsUid;
  const { keys, labels } = extractRequirements(submit?.data);
  return {
    roofTypes: (Array.isArray(selected) ? selected : []).map((key) =>
      optionUid(roof, key)
    ),
    tilt: number(TILT_UID),
    height: number(HEIGHT_UID),
    ...workFromNames([
      ...keys,
      ...Object.values(labels),
      ...extractSubmitFields(submit).components,
    ]),
  };
}

/** Speicher and Wallbox by the names or keys of what was ordered. */
export const workFromNames = (
  names: readonly string[]
): Pick<WorkFacts, "hasStorage" | "hasWallbox"> => ({
  hasStorage: names.some((name) => /speicher|battery|akku/i.test(name)),
  hasWallbox: names.some((name) => /wallbox/i.test(name)),
});
