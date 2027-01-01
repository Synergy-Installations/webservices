import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { recordChanges } from "../_audit";
import { json } from "../_auth";

/**
 * Settings are single documents with a name instead of an id. The
 * Änderungsprotokoll needs an id, so each has a fixed one here.
 */
const SETTINGS = {
  features: { entityId: "000000000000000000000001", label: "Funktionen" },
  montage: { entityId: "000000000000000000000002", label: "Montagekalender" },
  company: { entityId: "000000000000000000000003", label: "Firmendaten" },
  look: { entityId: "000000000000000000000004", label: "Logo und Farben" },
  calculation: {
    entityId: "000000000000000000000021",
    label: "Kalkulationswerte",
  },
  availability: {
    entityId: "000000000000000000000041",
    label: "Verfügbarkeit",
  },
  signIn: {
    entityId: "000000000000000000000042",
    label: "Anmeldung mit dem Firmenkonto",
  },
  assistant: { entityId: "000000000000000000000043", label: "Assistent" },
} as const;

/** Entry in the Änderungsprotokoll for a save on the settings page. */
export function recordSettings(
  ctx: AccessContext,
  which: keyof typeof SETTINGS,
  changes: readonly { key: string; before: unknown; after: unknown }[]
): Promise<void> {
  const { entityId, label } = SETTINGS[which];
  return recordChanges(
    ctx,
    { entityType: "settings", entityId },
    "update",
    "setting",
    changes,
    label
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
