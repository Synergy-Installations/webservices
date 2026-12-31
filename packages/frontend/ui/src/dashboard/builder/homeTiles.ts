/**
 * What can stand on the start page (/dashboard). A new tile is one entry
 * here and its name in `ENTRY_NAMES` (builder/listNames.ts of the backend).
 * Without `Tile` it is a part of SubmitList.tsx.
 */
import {
  arranged,
  type ListSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { type ComponentType, lazy } from "react";
import { AccessRequestsCard } from "../accessRequests/AccessRequestsCard";
import type { Viewer } from "../shared/viewer";
import { MyTasksCard } from "../steps/tasks/MyTasksCard";
import { TeamApplicationsCard } from "../submits/overview/TeamApplicationsCard";

export interface HomeTile {
  key: string;
  label: string;
  /** One sentence for the settings. */
  description: string;
  feature?: FeatureKey;
  allowed?: (viewer: Viewer) => boolean;
  /**
   * Small ones stand next to each other. They show nothing while there is
   * nothing to do.
   */
  size: "small" | "wide";
  /** Loaded when it is shown; gets `className`. */
  Tile?: ComponentType<{ className?: string }>;
  /** Half as wide as its neighbours. */
  isNarrow?: true;
  /** Came with „Menü und Startseite“: not there while that is off. */
  isExtra?: true;
}

export const HOME_TILES: readonly HomeTile[] = [
  {
    key: "start",
    label: "So geht’s los",
    description: "Die ersten Schritte in einer neuen Firma.",
    feature: "companySignUp",
    allowed: (viewer) => viewer.isAdmin && !viewer.isOperator,
    size: "wide",
    Tile: lazy(() => import("../portal/StartTile")),
  },
  {
    key: "jobs",
    label: "Angebotene Aufträge",
    description: "Aufträge anderer Firmen, die auf Ihre Antwort warten.",
    allowed: (viewer) => viewer.hasJobs,
    size: "wide",
    Tile: lazy(() => import("../portal/jobs/OffersTile")),
  },
  {
    key: "myTasks",
    label: "Meine Aufgaben",
    description: "Offene Schritte, für die Sie zuständig sind.",
    feature: "stepTasks",
    size: "small",
    Tile: MyTasksCard,
  },
  {
    key: "unread",
    label: "Ungelesene Nachrichten",
    description: "Anfragen mit Nachrichten, die Sie noch nicht gelesen haben.",
    feature: "unreadMessages",
    size: "small",
    Tile: lazy(() => import("./tiles/UnreadTile")),
    isExtra: true,
  },
  {
    key: "appointments",
    label: "Nächste Termine",
    description: "Montagen in den nächsten zwei Wochen.",
    allowed: (viewer) => viewer.canViewMontageCalendar,
    size: "small",
    Tile: lazy(() => import("./tiles/AppointmentsTile")),
    isExtra: true,
  },
  {
    key: "waiting",
    label: "Wartet auf Sie",
    description: "Was stillsteht, bis Sie freigeben, prüfen oder bestätigen.",
    feature: "todayPage",
    allowed: (viewer) => viewer.canSearchUsers || viewer.canViewMontageCalendar,
    size: "small",
    Tile: lazy(() => import("../daily/WaitingTile")),
  },
  {
    key: "quiet",
    label: "Lange nichts passiert",
    description: "Projekte, in denen sich lange nichts geändert hat.",
    feature: "todayPage",
    allowed: (viewer) => viewer.canSearchUsers,
    size: "small",
    Tile: lazy(() => import("../daily/QuietTile")),
  },
  {
    key: "accessRequests",
    label: "Anträge auf Zugriff",
    description: "Wer in eine Ihrer Anfragen möchte.",
    size: "small",
    Tile: AccessRequestsCard,
  },
  {
    key: "teamApplications",
    label: "Montageteam-Anträge",
    description: "Teams, die auf eine Antwort warten.",
    allowed: (viewer) => viewer.isMontageAdmin,
    size: "small",
    Tile: TeamApplicationsCard,
    isNarrow: true,
  },
  {
    key: "status",
    label: "Zahlen nach Status",
    description: "Wie viele Anfragen in welchem Schritt sind.",
    size: "wide",
  },
  {
    key: "submits",
    label: "Alle Anfragen",
    description: "Die Liste mit Suche und Filtern.",
    size: "wide",
  },
];

/** The tiles for a person, first as the company and then as they want it. */
export const visibleTiles = (
  viewer: Viewer,
  isOn: (feature: FeatureKey) => boolean,
  home: ListSetup | null,
  ownHome: ListSetup | null
): HomeTile[] =>
  arranged(
    arranged(
      HOME_TILES.filter(
        ({ feature, allowed, isExtra }) =>
          (!feature || isOn(feature)) &&
          (!allowed || allowed(viewer)) &&
          (!isExtra || isOn("menuEditor"))
      ),
      home,
      "home"
    ),
    ownHome,
    "home"
  );

/** Small tiles that follow each other share a row. */
export function tileRows(tiles: readonly HomeTile[]): HomeTile[][] {
  const rows: HomeTile[][] = [];
  for (const tile of tiles) {
    const last = rows.at(-1);
    if (tile.size === "small" && last?.[0].size === "small") last.push(tile);
    else rows.push([tile]);
  }
  return rows;
}
