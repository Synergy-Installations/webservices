import { useGetSetupQuery } from "@com.synergy/frontend-backend-dashboard/api/builder";
import type {
  OwnRole,
  RoleSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/roles";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";

const NONE: OwnRole[] = [];

/** The roles the company made itself, for the pages of administrators. */
export function useOwnRoles(): OwnRole[] {
  const { isAdmin } = useAccess();
  const { isOn } = useFeatures();
  const { data } = useGetSetupQuery("roles", {
    skip: !isAdmin || !isOn("ownRoles"),
  });
  return (data?.data.value as RoleSetup | undefined)?.roles ?? NONE;
}
