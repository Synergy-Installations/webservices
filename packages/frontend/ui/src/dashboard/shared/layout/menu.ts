/**
 * What stands in the menu of the dashboard, and who sees it — pure, so it can
 * be tested without React. Cosmetic: pages and routes check the rights and
 * the switches of the functions themselves.
 */
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardList,
  Hammer,
  FileInput,
  HandCoins,
  Handshake,
  History,
  LayoutGrid,
  ListChecks,
  LucideIcon,
  ReceiptText,
  Settings,
  UserPlus,
  Users,
} from "lucide-react";
import {
  arranged,
  type ListSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import { OPERATOR_SECTIONS } from "../../operator/sections";
import { SETTINGS_SECTIONS } from "../../settings/sections";
import { type Section, visibleSections } from "../sections/section";
import type { Viewer } from "../viewer";

/** /dashboard with the form „Neue Anfrage“ open. */
export const NEW_SUBMIT_HREF = "/dashboard?neu=1";

export interface MenuEntry {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Only while this function is switched on. */
  feature?: FeatureKey;
  allowed?: (viewer: Viewer) => boolean;
  /** A page of sections: there while the person has one of them. */
  sections?: readonly Section[];
}

/** What people open every day. */
const MAIN: readonly MenuEntry[] = [
  {
    key: "submits",
    label: "Alle Anfragen",
    href: "/dashboard",
    icon: LayoutGrid,
  },
  {
    key: "offers",
    label: "Angebote",
    href: "/dashboard/angebote",
    icon: ReceiptText,
    feature: "offers",
    allowed: (viewer) => viewer.canSeePrices,
  },
  {
    key: "calendar",
    label: "Montagekalender",
    href: "/dashboard/montagekalender",
    icon: CalendarDays,
    allowed: (viewer) => viewer.canViewMontageCalendar,
  },
  {
    key: "teams",
    label: "Teams & Anträge",
    href: "/dashboard/montagekalender/verwaltung",
    icon: Users,
    allowed: (viewer) => viewer.isMontageAdmin,
  },
  {
    key: "jobs",
    label: "Aufträge",
    href: "/dashboard/auftraege",
    icon: Hammer,
    allowed: (viewer) => viewer.hasJobs,
  },
  {
    key: "customerProjects",
    label: "Projekte bei anderen Firmen",
    href: "/dashboard/meine-projekte",
    icon: Building2,
    feature: "businessCustomers",
    // Who works in the company, not its customers.
    allowed: (viewer) => !viewer.canSignUpTeam,
  },
  {
    key: "teamSignup",
    label: "Als Montageteam registrieren",
    href: "/dashboard/montageteam",
    icon: UserPlus,
    allowed: (viewer) => viewer.canSignUpTeam,
  },
  {
    key: "companySignUp",
    label: "Eigene Firma anlegen",
    href: "/dashboard/firma-anlegen",
    icon: Building2,
    feature: "companySignUp",
    // Everybody else finds it where they change between companies.
    allowed: (viewer) => viewer.isWithoutCompany,
  },
];

/** What the office needs now and then: together under „Verwaltung“. */
const OFFICE: readonly MenuEntry[] = [
  {
    key: "partners",
    label: "Partner & Preise",
    href: "/dashboard/partner",
    icon: Handshake,
    feature: "dealers",
    allowed: (viewer) => viewer.canManageOffers,
  },
  {
    key: "incomingInvoices",
    label: "Eingangsrechnungen",
    href: "/dashboard/eingangsrechnungen",
    icon: FileInput,
    feature: "settlements",
    allowed: (viewer) => viewer.canSeePrices,
  },
  {
    key: "funding",
    label: "Förderungen",
    href: "/dashboard/foerderungen",
    icon: HandCoins,
    feature: "fundingInfo",
    allowed: (viewer) => viewer.canManageOffers,
  },
  {
    key: "questionnaires",
    label: "Fragebögen",
    href: "/dashboard/frageboegen",
    icon: ClipboardList,
    feature: "questionnaires",
    allowed: (viewer) => viewer.isAdmin,
  },
  {
    key: "evaluation",
    label: "Auswertung",
    href: "/dashboard/auswertung",
    icon: BarChart3,
    feature: "evaluation",
    allowed: (viewer) => viewer.canManageOffers,
  },
  {
    key: "weeklyCheck",
    label: "Prüfliste",
    href: "/dashboard/pruefliste",
    icon: ListChecks,
    feature: "weeklyCheck",
    allowed: (viewer) => viewer.canSearchUsers,
  },
  {
    key: "auditLog",
    label: "Änderungsprotokoll",
    href: "/dashboard/protokoll",
    icon: History,
    allowed: (viewer) => viewer.isAdmin,
  },
  {
    key: "settings",
    label: "Einstellungen",
    href: "/dashboard/einstellungen",
    icon: Settings,
    sections: SETTINGS_SECTIONS,
  },
  {
    key: "operator",
    label: "Betreiber",
    href: "/dashboard/betreiber",
    icon: Building2,
    sections: OPERATOR_SECTIONS,
  },
];

/** Everything that can stand in the menu, for „Menü und Startseite“. */
export const MENU_ENTRIES: readonly MenuEntry[] = [...MAIN, ...OFFICE];

export const isOfficeEntry = (key: string): boolean =>
  OFFICE.some((entry) => entry.key === key);

export interface DashboardMenu {
  main: MenuEntry[];
  /** Empty or at least two entries: a single one stands in `main`. */
  office: MenuEntry[];
}

export function dashboardMenu(
  viewer: Viewer,
  isOn: (feature: FeatureKey) => boolean,
  /** How the company arranged it for this person. */
  setup: ListSetup | null = null
): DashboardMenu {
  const visible = ({ feature, allowed, sections }: MenuEntry) =>
    (!allowed || allowed(viewer)) &&
    (!feature || isOn(feature)) &&
    (!sections || visibleSections(sections, viewer, isOn).length > 0);
  const main = arranged(MAIN.filter(visible), setup, "menu");
  const office = arranged(OFFICE.filter(visible), setup, "menu");
  return office.length === 1
    ? { main: [...main, ...office], office: [] }
    : { main, office };
}

/**
 * The entry the open page belongs to: the longest address that fits, so
 * „Teams & Anträge“ does not also mark the Montagekalender. Pages without an
 * entry of their own mark nothing.
 */
export function activeEntry(
  path: string,
  { main, office }: DashboardMenu
): string | null {
  const clean = path.replace(/\/+$/, "");
  const fits = ({ key, href }: MenuEntry) =>
    key === "submits"
      ? clean === href || clean.startsWith("/dashboard/submits/")
      : clean === href || clean.startsWith(`${href}/`);
  const found = [...main, ...office]
    .filter(fits)
    .sort((a, b) => b.href.length - a.href.length);
  return found[0]?.key ?? null;
}
