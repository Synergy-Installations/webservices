/** „143 Kunden und Kontakte neu, 12 ergänzt“, for the log and the cards. Pure. */
import type { TargetCounts } from "./run";
import { IMPORT_TARGETS, TARGET_KEYS } from "./targets";

export const countsText = (counts: TargetCounts): string =>
  TARGET_KEYS.flatMap((target) => {
    const { created = 0, changed = 0 } = counts[target] ?? {};
    const parts = [
      created ? `${created} neu` : "",
      changed ? `${changed} ergänzt` : "",
    ].filter(Boolean);
    return parts.length
      ? [`${IMPORT_TARGETS[target].name}: ${parts.join(", ")}`]
      : [];
  }).join(" · ") || "nichts";
