/**
 * Vouchers („Gutscheine“) for the first months or for good. Pure, also for
 * the browser.
 */
import { isDayKey, isObject, readNumber, readText } from "../platform/inputs";
import { formatCents, parseEuro, percentOf } from "../platform/money";

/** Off the net price: either per cent or an amount per invoice. */
export interface CouponValue {
  percent: number | null;
  cents: number | null;
  /** How many months; null: as long as the subscription runs. */
  months: number | null;
}

export interface CouponInput extends CouponValue {
  /** What the company types, in capital letters. */
  code: string;
  /** Last day on which it can be used, "YYYY-MM-DD"; null: no end. */
  lastDay: string | null;
  /** How often altogether; null: no limit. */
  mostUses: number | null;
}

export interface Coupon extends CouponInput {
  id: string;
  used: number;
  retired: boolean;
}

export type CouponErrors = Partial<Record<keyof CouponInput, string>>;

export const readCouponCode = (value: unknown): string =>
  readText(value).toUpperCase().replace(/\s+/g, "");

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === "";

export function parseCoupon(
  body: unknown
): { value: CouponInput } | { errors: CouponErrors } {
  const input = isObject(body) ? body : {};
  const errors: CouponErrors = {};
  const code = readCouponCode(input.code);
  if (!/^[A-Z0-9][A-Z0-9-]{2,29}$/.test(code)) {
    errors.code = "Bitte 3 bis 30 Buchstaben und Ziffern, ohne Umlaute.";
  }
  const whole = (
    key: "months" | "mostUses",
    most: number,
    error: string
  ): number | null => {
    if (isEmpty(input[key])) return null;
    const number = readNumber(input[key]);
    if (number && Number.isInteger(number) && number > 0 && number <= most) {
      return number;
    }
    errors[key] = error;
    return null;
  };

  let percent: number | null = null;
  let cents: number | null = null;
  if (!isEmpty(input.percent)) {
    percent = readNumber(input.percent);
    if (percent === null || percent <= 0 || percent > 100) {
      errors.percent = "Bitte 1 bis 100 eintragen.";
    }
  }
  if (!isEmpty(input.cents)) {
    cents =
      typeof input.cents === "number" ? input.cents : parseEuro(input.cents);
    if (cents === null || !Number.isInteger(cents) || cents <= 0) {
      errors.cents = "Bitte einen Betrag eintragen, z. B. 10,00.";
    }
  }
  if (
    !errors.percent &&
    !errors.cents &&
    (percent === null) === (cents === null)
  ) {
    errors.percent = "Bitte entweder Prozent oder einen Betrag eintragen.";
  }

  const months = whole("months", 60, "Bitte 1 bis 60 Monate eintragen.");
  const mostUses = whole("mostUses", 100_000, "Bitte eine Zahl eintragen.");
  const lastDay = isEmpty(input.lastDay) ? null : input.lastDay;
  if (lastDay !== null && !isDayKey(lastDay)) {
    errors.lastDay = "Bitte einen Tag wählen.";
  }
  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      code,
      percent,
      cents,
      months,
      mostUses,
      lastDay: lastDay as string | null,
    },
  };
}

/** A sentence if it cannot be used (any more). */
export function couponProblem(
  coupon: Pick<Coupon, "lastDay" | "mostUses" | "used" | "retired"> | null,
  today: string
): string | null {
  if (!coupon || coupon.retired) return "Diesen Gutschein gibt es nicht.";
  if (coupon.lastDay && coupon.lastDay < today) {
    return "Dieser Gutschein ist abgelaufen.";
  }
  if (coupon.mostUses !== null && coupon.used >= coupon.mostUses) {
    return "Dieser Gutschein ist schon aufgebraucht.";
  }
  return null;
}

/** What it takes off a net amount; never more than there is. */
export const discountOf = (
  netCents: number,
  { percent, cents }: Pick<CouponValue, "percent" | "cents">
): number =>
  Math.min(
    netCents,
    percent !== null ? percentOf(netCents, percent) : (cents ?? 0)
  );

/** „20 % weniger“, „10,00 € weniger“ */
export const discountText = ({
  percent,
  cents,
}: Pick<CouponValue, "percent" | "cents">): string =>
  `${
    percent !== null
      ? `${String(percent).replace(".", ",")} %`
      : formatCents(cents ?? 0)
  } weniger`;

/** „20 % weniger für 3 Monate“ */
export const couponText = (value: CouponValue): string =>
  `${discountText(value)} ${
    value.months === null
      ? "auf Dauer"
      : value.months === 1
        ? "für 1 Monat"
        : `für ${value.months} Monate`
  }`;
