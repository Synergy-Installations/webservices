import type { Section } from "../../shared/sections/section";
import { kalender } from "./kalender";
import { konto } from "./konto";
import { mitteilungen } from "./mitteilungen";
import { profil } from "./profil";
import { sprache } from "./sprache";
import { startseite } from "./startseite";

/** „Persönliche Einstellungen“ (/dashboard/ich/<key>), for every person. */
export const PERSONAL_SECTIONS: readonly Section[] = [
  profil,
  sprache,
  startseite,
  kalender,
  mitteilungen,
  konto,
];
