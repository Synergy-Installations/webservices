import {
  PACKAGE_LIMITS,
  readPackage,
  type SetupPackage,
} from "@com.synergy/frontend-backend-dashboard/builder/setupPackage";

export const NO_SETUP_FILE =
  "Das ist keine Datei mit Einstellungen. Bitte eine nehmen, die Sie hier heruntergeladen haben.";

/** The setup in a chosen file; null if it is something else. */
export async function readSetupFile(file: File): Promise<SetupPackage | null> {
  if (file.size > PACKAGE_LIMITS.size) return null;
  try {
    return readPackage(JSON.parse(await file.text()));
  } catch {
    return null;
  }
}

export const setupFileName = (setup: SetupPackage): string =>
  `einstellungen-${setup.madeAt.slice(0, 10)}.json`;
