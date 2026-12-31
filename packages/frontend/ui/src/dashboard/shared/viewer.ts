import { runsInApp } from "@com.synergy/frontend-backend-dashboard/billing/planHint";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";

/**
 * What the menu and the lists of pages need to know about the person.
 * Cosmetic: pages and routes check the rights themselves.
 */
export interface Viewer {
  isAdmin: boolean;
  /** Works in the area of SYNERGIE, not in that of another company. */
  isOperator: boolean;
  isMontageAdmin: boolean;
  canViewMontageCalendar: boolean;
  canSeePrices: boolean;
  canManageOffers: boolean;
  /** „Kontakte“: may read every Anfrage. */
  canSeeContacts: boolean;
  /** Belongs to the office. */
  canSearchUsers: boolean;
  /** Logged in, but neither office nor Monteur. */
  canSignUpTeam: boolean;
  /** Belongs to no company so far. */
  isWithoutCompany: boolean;
  /** Does jobs for other companies, or was offered one. */
  hasJobs: boolean;
  /** In one of the apps: nothing there may lead to buying something. */
  isInApp?: boolean;
}

export function useViewer(): { viewer: Viewer; isLoading: boolean } {
  const access = useAccess();
  return {
    viewer: {
      ...access,
      canSignUpTeam: !!access.me && access.role === "customer",
      isWithoutCompany: !!access.me && !access.me.companies.length,
      hasJobs: !!access.me?.hasJobs,
      isInApp: runsInApp(),
    },
    isLoading: access.isLoading,
  };
}
