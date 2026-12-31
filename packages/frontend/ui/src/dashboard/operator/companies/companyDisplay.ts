import type { ListedCompany } from "@com.synergy/frontend-backend-dashboard/api/companies";
import { STATE_NAMES } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import {
  type CompanyKind,
  type CompanyState,
  NEW_COMPANY_KINDS,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { dayText } from "../../billing/texts";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";
import type { StatusTone } from "../../shared/page/StatusBadge";
import { fileSizeLabel } from "../../submits/assets/assetDisplay";

export const KIND_NAMES: Record<CompanyKind, string> = {
  operator: "Betreiber",
  ...NEW_COMPANY_KINDS,
};

export const STATE_TONES: Record<CompanyState, StatusTone> = {
  active: "success",
  readOnly: "warning",
  closed: "neutral",
};

/** What each state means for the people of the company. */
export const STATE_HELP: Record<CompanyState, string> = {
  active: "Alles funktioniert.",
  readOnly:
    "Alle können ansehen und herunterladen, aber nichts mehr ändern. Bezahlen geht weiterhin.",
  closed:
    "Nur Administratoren der Firma kommen noch hinein, und nur zum Herunterladen ihrer Daten.",
};

/** „heute“, „gestern“, „12.12.2026“ or „noch nie“. */
export function lastActive(
  iso: string | null,
  now: Date,
  t: Translate = asWritten
): string {
  if (!iso) return t("noch nie");
  const day = (date: Date) =>
    date.toLocaleDateString("de-AT", {
      timeZone: "Europe/Vienna",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  const shown = day(new Date(iso));
  if (shown === day(now)) return t("heute");
  if (shown === day(new Date(now.getTime() - 24 * 60 * 60 * 1000))) {
    return t("gestern");
  }
  return shown;
}

/** The plan, or how long it goes without one. */
export const planText = (
  { plan, withoutPlan }: Pick<ListedCompany, "plan" | "withoutPlan">,
  t: Translate = asWritten
): string =>
  plan ??
  t(
    withoutPlan
      ? withoutPlan.isLocked
        ? `keines, seit ${dayText(withoutPlan.lockAt)} nur lesen`
        : `keines, geht noch bis ${dayText(withoutPlan.lockAt)}`
      : "keines"
  );

/** Label and value for each count; never anything out of the company. */
export const numbersOf = (
  company: ListedCompany,
  now: Date,
  t: Translate = asWritten
): { label: string; value: string }[] => [
  { label: "Abo", value: planText(company, t) },
  { label: "Personen", value: company.people.toLocaleString("de-AT") },
  { label: "Projekte", value: company.projects.toLocaleString("de-AT") },
  { label: "Speicher", value: fileSizeLabel(company.storage) },
  { label: "Zuletzt aktiv", value: lastActive(company.lastActiveAt, now, t) },
];

/** By name, address, kind, state or subscription; every word has to be there. */
export function findCompanies(
  companies: readonly ListedCompany[],
  search: string
): ListedCompany[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return companies.filter((company) => {
    const text = [
      company.name,
      company.slug,
      ...company.domains.map(({ host }) => host),
      KIND_NAMES[company.kind],
      STATE_NAMES[company.state],
      planText(company),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
