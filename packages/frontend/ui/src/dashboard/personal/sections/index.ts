import type { Section } from "../../shared/sections/section";
import { mitteilungen } from "./mitteilungen";
import { sprache } from "./sprache";
import { startseite } from "./startseite";

/** „Persönliche Einstellungen“ (/dashboard/ich/<key>), for every person. */
export const PERSONAL_SECTIONS: readonly Section[] = [
  sprache,
  startseite,
  mitteilungen,
];
