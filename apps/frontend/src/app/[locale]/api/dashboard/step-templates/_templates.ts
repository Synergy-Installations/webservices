import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import type { AuditAction } from "@com.synergy/frontend-backend-dashboard/audit";
import { recordChanges } from "../_audit";
import { settingId } from "../_settingIds";

/** Entry in the Änderungsprotokoll for a change of a Vorlage. */
export const recordTemplate = (
  ctx: AccessContext,
  action: AuditAction,
  name: string,
  changes: readonly { key: string; before: unknown; after: unknown }[]
): Promise<void> =>
  recordChanges(
    ctx,
    { entityType: "settings", entityId: settingId("templates") },
    action,
    "setting",
    changes,
    `Vorlage „${name}“`
  );
