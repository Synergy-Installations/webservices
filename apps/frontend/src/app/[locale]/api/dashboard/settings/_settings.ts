import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { recordChanges } from "../_audit";
import { json } from "../_auth";
import { settingId, type SettingName } from "../_settingIds";

/** What they are called in the Änderungsprotokoll. */
const LABELS = {
  features: "Funktionen",
  montage: "Montagekalender",
  company: "Firmendaten",
  look: "Logo und Farben",
  calculation: "Kalkulationswerte",
  availability: "Verfügbarkeit",
  signIn: "Anmeldung mit dem Firmenkonto",
  assistantKeeping: "Assistent",
} satisfies Partial<Record<SettingName, string>>;

/** Entry in the Änderungsprotokoll for a save on the settings page. */
export function recordSettings(
  ctx: AccessContext,
  which: keyof typeof LABELS,
  changes: readonly { key: string; before: unknown; after: unknown }[]
): Promise<void> {
  return recordChanges(
    ctx,
    { entityType: "settings", entityId: settingId(which) },
    "update",
    "setting",
    changes,
    LABELS[which]
  );
}

/** 400 with a sentence for each wrong field; what was typed stays there. */
export const refuse = (fields: Record<string, string | undefined>) =>
  json(
    {
      success: false,
      error: "Nicht gespeichert. Bitte die markierten Felder prüfen.",
      fields,
    },
    400
  );
