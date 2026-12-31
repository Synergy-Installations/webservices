/**
 * The tabs of an Anfrage and who sees them — pure, so it can be tested
 * without React. Cosmetic: the routes check rights and switches themselves.
 */
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  arranged,
  type ListSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import {
  Boxes,
  CalendarDays,
  ClipboardList,
  FileText,
  HardHat,
  Home,
  ListChecks,
  LucideIcon,
  MessageSquare,
  ReceiptText,
  Users,
} from "lucide-react";
import type { SubmitTabKey } from "./activeSubmitTab";

export interface SubmitTabViewer {
  canSeePrices: boolean;
  /** The customer who sent the Anfrage. */
  isCustomer: boolean;
  /** Office or Monteur, not somebody else who was let in. */
  isOnTeam: boolean;
}

export interface SubmitTab {
  key: SubmitTabKey;
  label: string;
  /** After /dashboard/submits/<id>. The addresses are in e-mails: keep them. */
  path: string;
  icon: LucideIcon;
  /** One of these functions has to be switched on. */
  features?: readonly FeatureKey[];
  allowed?: (
    viewer: SubmitTabViewer,
    isOn: (feature: FeatureKey) => boolean
  ) => boolean;
}

export const SUBMIT_TABS: readonly SubmitTab[] = [
  { key: "overview", label: "Übersicht", path: "", icon: Home },
  { key: "steps", label: "Schritte", path: "/steps", icon: ListChecks },
  {
    key: "offer",
    label: "Angebot",
    path: "/angebot",
    icon: ReceiptText,
    features: ["offers"],
    allowed: (viewer) => viewer.canSeePrices || viewer.isCustomer,
  },
  {
    key: "material",
    label: "Material",
    path: "/material",
    icon: Boxes,
    features: ["materialList"],
    allowed: (viewer) => viewer.isOnTeam,
  },
  {
    key: "onSite",
    label: "Vor Ort",
    path: "/vor-ort",
    icon: HardHat,
    features: ["extraServices"],
    // What customers may confirm stands in their overview.
    allowed: (viewer) => viewer.isOnTeam,
  },
  {
    key: "messages",
    label: "Nachrichten",
    path: "/chats",
    icon: MessageSquare,
  },
  { key: "documents", label: "Dokumente", path: "/vaults", icon: FileText },
  {
    key: "papers",
    label: "Unterlagen",
    path: "/unterlagen",
    icon: ClipboardList,
    features: ["workDocuments", "handoverFolder", "signatures"],
    // Customers have the Abschlussmappe here, and what they signed.
    allowed: (viewer, isOn) =>
      viewer.isOnTeam ||
      (viewer.isCustomer && (isOn("handoverFolder") || isOn("signatures"))),
  },
  {
    key: "appointment",
    label: "Termin",
    path: "/montagekalender",
    icon: CalendarDays,
  },
  { key: "people", label: "Personen", path: "/members", icon: Users },
];

export const submitTab = (key: SubmitTabKey): SubmitTab =>
  SUBMIT_TABS.find((tab) => tab.key === key) as SubmitTab;

export const visibleSubmitTabs = (
  viewer: SubmitTabViewer,
  isOn: (feature: FeatureKey) => boolean,
  /** How the company arranged them for this person. */
  setup: ListSetup | null = null
): SubmitTab[] =>
  arranged(
    SUBMIT_TABS.filter(
      ({ features, allowed }) =>
        (!features || features.some(isOn)) &&
        (!allowed || allowed(viewer, isOn))
    ),
    setup,
    "tabs"
  );
