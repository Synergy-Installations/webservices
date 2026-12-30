/**
 * What stands in the menu of the dashboard, and who sees it — pure, so it can
 * be tested without React. Cosmetic: pages and routes check the rights and
 * the switches of the functions themselves.
 */
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  BarChart3,
  CalendarDays,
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

/** /dashboard with the form „Neue Anfrage“ open. */
export const NEW_SUBMIT_HREF = "/dashboard?neu=1";

export interface MenuViewer {
  isAdmin: boolean;
  isMontageAdmin: boolean;
  canViewMontageCalendar: boolean;
  canSeePrices: boolean;
  canManageOffers: boolean;
  /** Belongs to the office. */
  canSearchUsers: boolean;
  /** Logged in, but not part of a Montageteam. */
  canSignUpTeam: boolean;
}

export interface MenuEntry {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Only while this function is switched on. */
  feature?: FeatureKey;
  allowed: (viewer: MenuViewer) => boolean;
}

/** What people open every day. */
const MAIN: readonly MenuEntry[] = [
  {
    key: "submits",
    label: "Alle Anfragen",
    href: "/dashboard",
    icon: LayoutGrid,
    allowed: () => true,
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
    key: "teamSignup",
    label: "Als Montageteam registrieren",
    href: "/dashboard/montageteam",
    icon: UserPlus,
    allowed: (viewer) => viewer.canSignUpTeam,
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
    key: "funding",
    label: "Förderungen",
    href: "/dashboard/foerderungen",
    icon: HandCoins,
    feature: "fundingInfo",
    allowed: (viewer) => viewer.canManageOffers,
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
    allowed: (viewer) => viewer.isAdmin,
  },
];

export interface DashboardMenu {
  main: MenuEntry[];
  /** Empty or at least two entries: a single one stands in `main`. */
  office: MenuEntry[];
}

export function dashboardMenu(
  viewer: MenuViewer,
  isOn: (feature: FeatureKey) => boolean
): DashboardMenu {
  const visible = ({ feature, allowed }: MenuEntry) =>
    allowed(viewer) && (!feature || isOn(feature));
  const main = MAIN.filter(visible);
  const office = OFFICE.filter(visible);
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
