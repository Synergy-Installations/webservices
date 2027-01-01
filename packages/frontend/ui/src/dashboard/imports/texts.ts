/** What the pages of „Importieren“ say about an import. Pure. */
import {
  type ImportRunView,
  isWorking,
  type RunState,
  type TargetCounts,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import {
  IMPORT_TARGETS,
  type ImportTarget,
  TARGET_KEYS,
} from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";
import type { StatusTone } from "../shared/page/StatusBadge";

export const IMPORT_PAGE = "/dashboard/einstellungen/importieren";

/** What lands on the computer; the tables themselves are German as well. */
export const FILE_NAMES = {
  problems: "Zeilen mit Fehlern.csv",
  template: (target: ImportTarget) =>
    `Vorlage ${IMPORT_TARGETS[target].name}.xlsx`,
};

export const TONES: Record<RunState, StatusTone> = {
  uploading: "neutral",
  opening: "info",
  draft: "info",
  reading: "info",
  applying: "info",
  stopped: "warning",
  done: "success",
  undoing: "info",
  undone: "neutral",
};

/** For one kind of thing: „143 neu, 12 ergänzt“. */
export const countText = (
  t: Translate,
  { created, changed }: { created: number; changed: number }
): string =>
  [created ? t(`${created} neu`) : "", changed ? t(`${changed} ergänzt`) : ""]
    .filter(Boolean)
    .join(", ");

export const countLines = (
  t: Translate,
  counts: TargetCounts
): { target: ImportTarget; name: string; text: string }[] =>
  TARGET_KEYS.flatMap((target) => {
    const found = counts[target];
    const text = found ? countText(t, found) : "";
    return text ? [{ target, name: t(IMPORT_TARGETS[target].name), text }] : [];
  });

/** In how many percent; null: nobody can tell yet. */
export const percentOf = ({
  state,
  progress,
}: Pick<ImportRunView, "state" | "progress">): number | null =>
  isWorking(state) && progress && progress.total > 0
    ? Math.min(100, Math.round((progress.done / progress.total) * 100))
    : null;
