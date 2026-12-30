import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import type { AuditAction } from "@com.synergy/frontend-backend-dashboard/audit";
import { recordChanges } from "../_audit";

/** Vorlagen have a name for a key; the Änderungsprotokoll needs an id. */
const TEMPLATES_ENTITY_ID = "000000000000000000000004";

/** Entry in the Änderungsprotokoll for a change of a Vorlage. */
export const recordTemplate = (
  ctx: AccessContext,
  action: AuditAction,
  name: string,
  changes: readonly { key: string; before: unknown; after: unknown }[]
): Promise<void> =>
  recordChanges(
    ctx,
    { entityType: "settings", entityId: TEMPLATES_ENTITY_ID },
    action,
    "setting",
    changes,
    `Vorlage „${name}“`
  );
