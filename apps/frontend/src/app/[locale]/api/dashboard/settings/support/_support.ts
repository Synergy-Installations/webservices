import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  formatUntil,
  SUPPORT_LEVELS,
  type SupportLevel,
} from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import {
  grantSupport,
  type RunningSupport,
} from "@com.synergy/frontend-backend-dashboard/companies/supportStore";
import { recordChanges } from "../../_audit";

/** „Zugang für Hilfe“ in the Änderungsprotokoll of the company. */
export function recordSupport(
  ctx: AccessContext,
  { id, level, until }: RunningSupport,
  what: "granted" | "ended"
): Promise<void> {
  const text = `${SUPPORT_LEVELS[level].label}, bis ${formatUntil(until)}`;
  const isGranted = what === "granted";
  return recordChanges(
    ctx,
    { entityType: "supportAccess", entityId: id },
    isGranted ? "create" : "update",
    "release",
    [
      {
        key: "Zugang für SYNERGIE",
        before: isGranted ? null : text,
        after: isGranted ? text : null,
      },
    ],
    "Zugang für Hilfe"
  );
}

/** Lets SYNERGIE in. Whoever calls it checked the person and the switch. */
export async function letSupportIn(
  ctx: AccessContext,
  grant: { level: SupportLevel; until: Date }
): Promise<void> {
  const granted = await grantSupport(grant, ctx.dbUserId);
  await recordSupport(ctx, granted, "granted");
}
