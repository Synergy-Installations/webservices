/**
 * The plan in words: the same short lines for the visitor, the office and the
 * e-mails. The texts come from `LandingPage.PvConfigurator` in the messages,
 * through the translate function of whoever asks (browser or server).
 */
import { areaKwp, consumptionOf, evaluatePlan } from "./energy";
import { PvArea, PvPlan } from "./plan";

export type Translate = (
  key: string,
  values?: Record<string, string | number>
) => string;

export interface PvFormats {
  number: (value: number, digits?: number) => string;
  euro: (value: number) => string;
  percent: (share: number) => string;
  /** 0 = January. */
  month: (month: number, length?: "long" | "short") => string;
}

/** Numbers as the rest of the website writes them: 1.234,5 or 1,234.5. */
export function pvFormats(locale: string): PvFormats {
  const english = locale.startsWith("en");
  const numbers = english ? "en-GB" : "de-DE";
  const dates = english ? "en-GB" : "de-AT";
  return {
    number: (value, digits = 0) =>
      new Intl.NumberFormat(numbers, { maximumFractionDigits: digits }).format(
        // "+ 0" turns a rounded -0 into 0.
        Number(value.toFixed(digits)) + 0
      ),
    euro: (value) =>
      new Intl.NumberFormat(numbers, {
        style: "currency",
        currency: "EUR",
        maximumFractionDigits: 0,
      }).format(Math.round(value) + 0),
    percent: (share) =>
      new Intl.NumberFormat(numbers, {
        style: "percent",
        maximumFractionDigits: 0,
      }).format(share),
    month: (month, length = "long") =>
      new Intl.DateTimeFormat(dates, {
        month: length,
        timeZone: "UTC",
      }).format(Date.UTC(2026, month, 1)),
  };
}

/**
 * A typed number, as people write it: "1.200", "1 200", "7,5" or "7.5".
 * Null if it is none.
 */
export function parseNumber(text: string): number | null {
  const compact = text.replace(/[\s']/g, "");
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(compact)) {
    return Number(compact.replace(/[.,]/g, ""));
  }
  if (!/^[\d.,]*\d[\d.,]*$/.test(compact)) return null;
  const at = Math.max(compact.lastIndexOf(","), compact.lastIndexOf("."));
  const value =
    at < 0
      ? Number(compact)
      : Number(
          `${compact.slice(0, at).replace(/[.,]/g, "")}.${compact.slice(at + 1)}`
        );
  return Number.isFinite(value) ? value : null;
}

export const COMPASS_POINTS = [
  "south",
  "southWest",
  "west",
  "northWest",
  "north",
  "northEast",
  "east",
  "southEast",
] as const;
export type CompassPoint = (typeof COMPASS_POINTS)[number];

/** The nearest of the eight directions for an azimuth (0 = south). */
export const compassPoint = (azimuth: number): CompassPoint =>
  COMPASS_POINTS[((Math.round(azimuth / 45) % 8) + 8) % 8];

export interface SummaryRow {
  key: string;
  label: string;
  value: string;
}

function describeArea(area: PvArea, t: Translate, f: PvFormats): string {
  const kwp = t("units.kwp", { value: f.number(areaKwp(area), 1) });
  const size =
    area.mode === "modules"
      ? t("summary.modules", {
          count: f.number(area.moduleCount),
          power: f.number(area.moduleWp),
        })
      : t("units.m2", { value: f.number(area.areaM2) });
  return [
    area.covering
      ? `${t(`mounts.${area.mount}`)} (${t(`coverings.${area.covering}`)})`
      : t(`mounts.${area.mount}`),
    size,
    kwp,
    t(`directions.${compassPoint(area.azimuth)}`),
    t("summary.tilt", { degrees: f.number(area.tilt) }),
    ...(area.offMonths.length
      ? [
          t("summary.offMonths", {
            months: area.offMonths.map((m) => f.month(m, "short")).join(", "),
          }),
        ]
      : []),
    ...(area.active ? [] : [t("summary.inactive")]),
  ].join(", ");
}

function describeConsumption(plan: PvPlan, t: Translate, f: PvFormats): string {
  const { total, heating, eCar } = consumptionOf(plan);
  const kwh = (value: number) => t("units.kwh", { value: f.number(value) });
  const parts = [
    plan.heating !== "none"
      ? `${t(`summary.heatings.${plan.heating}`)} ${kwh(heating)}`
      : "",
    plan.eCar !== "no" ? `${t(`summary.eCars.${plan.eCar}`)} ${kwh(eCar)}` : "",
  ].filter(Boolean);
  const year = t("summary.perYear", { value: kwh(total) });
  return parts.length
    ? `${year} (${t("summary.including", { parts: parts.join(", ") })})`
    : year;
}

/** The plan in lines, from the building to what the system yields. */
export function planRows(
  plan: PvPlan,
  t: Translate,
  f: PvFormats
): SummaryRow[] {
  const rows: SummaryRow[] = [];
  const add = (
    key: string,
    value: string,
    label = t(`summary.labels.${key}`)
  ) =>
    // Soft hyphens are for narrow cards; in an e-mail they can show up.
    rows.push({ key, label, value: value.replace(/\u00ad/g, "") });

  if (plan.situation) {
    const building = t(`situations.${plan.situation}.title`);
    const country = plan.own?.country ?? "AT";
    const place =
      plan.postalCode && country !== "AT"
        ? `${country} ${plan.postalCode}`
        : plan.postalCode;
    add("building", place ? `${building}, ${place}` : building);
    add("consumption", describeConsumption(plan, t, f));
  }
  plan.areas.forEach((area, index) => {
    // Somebody opened this one and has not entered a size yet.
    if (areaKwp(area) <= 0) return;
    add(
      `area-${index + 1}`,
      describeArea(area, t, f),
      t("summary.labels.area", { number: index + 1 })
    );
  });

  // Only in the configurator of a company.
  if (plan.own?.module) add("module", plan.own.module.name);
  if (plan.own?.extras.length) {
    add("extras", plan.own.extras.map(({ name }) => name).join(", "));
  }

  const result = evaluatePlan(plan);
  if (result) {
    const { size, year } = result;
    const kwp = t("units.kwp", { value: f.number(size.kwp, 1) });
    add(
      "system",
      size.storageKwh > 0
        ? t("summary.withStorage", {
            kwp,
            storage: t("units.kwh", { value: f.number(size.storageKwh, 1) }),
          })
        : t("summary.withoutStorage", { kwp })
    );
    add(
      "production",
      t("summary.perYear", {
        value: t("units.kwh", { value: f.number(year.production) }),
      })
    );
    add("autarky", f.percent(year.autarky));
    add("ownUse", f.percent(year.ownUse));
  }
  return rows;
}
