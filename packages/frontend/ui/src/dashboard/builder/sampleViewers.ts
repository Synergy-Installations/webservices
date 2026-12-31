/** Somebody with a certain role, to show how it looks for them. Pure. */
import {
  canManageOffers,
  canSearchUsers,
  canViewMontageCalendar,
  canSeeContacts,
  canSeePrices,
  deriveAccess,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  type AudienceKey,
  isBaseRole,
  ownRoleKey,
} from "@com.synergy/frontend-backend-dashboard/builder/audiences";
import type { CompanySummary } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import type { Viewer } from "../shared/viewer";
import type { SubmitTabViewer } from "../submits/tabs/submitTabs";

const RIGHTS = {
  admin: ["all:*"],
  office: ["all:submits", "all:status", "submit:*", "montage:*", "offer:*"],
  crew: [],
  customer: [],
} as const;

export interface SampleRole {
  id: string;
  name: string;
  rights?: readonly string[];
}

export function sampleViewer(
  role: AudienceKey | "everyone",
  company: CompanySummary,
  roles: readonly SampleRole[] = []
): { viewer: Viewer; tabs: SubmitTabViewer } {
  const own = roles.find(({ id }) => ownRoleKey(id) === role);
  const rights: readonly string[] =
    own?.rights ?? (isBaseRole(role) ? RIGHTS[role] : RIGHTS.admin);
  const isCustomer = role === "customer";
  // Whoever has no rights and is no customer works in a team.
  const inTeam = !isCustomer && !rights.length;
  const ctx = deriveAccess({
    userId: "sample",
    dbUserId: "sample",
    accessRights: [...rights],
    montageTeamId: inTeam ? "sample" : null,
    company,
  });
  return {
    viewer: {
      isAdmin: ctx.isAdmin,
      isOperator: ctx.isOperator,
      isMontageAdmin: ctx.isMontageAdmin,
      canViewMontageCalendar: canViewMontageCalendar(ctx),
      canSeePrices: canSeePrices(ctx),
      canManageOffers: canManageOffers(ctx),
      canSearchUsers: canSearchUsers(ctx),
      canSeeContacts: canSeeContacts(ctx),
      canSignUpTeam: ctx.role === "customer",
      isWithoutCompany: isCustomer,
      hasJobs: false,
    },
    tabs: {
      canSeePrices: canSeePrices(ctx),
      isCustomer,
      isOnTeam: !isCustomer,
    },
  };
}
