import type { Section } from "../../shared/sections/section";
import { ablaeufe } from "./ablaeufe";
import { abo } from "./abo";
import { adressen } from "./adressen";
import { anmeldung } from "./anmeldung";
import { claude } from "./claude";
import { daten } from "./daten";
import { felder } from "./felder";
import { firma } from "./firma";
import { fragebogen } from "./fragebogen";
import { funktionen } from "./funktionen";
import { importieren } from "./importieren";
import { leistungen } from "./leistungen";
import { menue } from "./menue";
import { mitteilungen } from "./mitteilungen";
import { montagekalender } from "./montagekalender";
import { personen } from "./personen";
import { rechtliches } from "./rechtliches";
import { regeln } from "./regeln";
import { rollen } from "./rollen";
import { rundgang } from "./rundgang";
import { support } from "./support";
import { texte } from "./texte";
import { verfuegbarkeit } from "./verfuegbarkeit";
import { verlauf } from "./verlauf";
import { zahlungen } from "./zahlungen";

/** „Einstellungen“ (/dashboard/einstellungen/<key>), in the order of the list. */
export const SETTINGS_SECTIONS: readonly Section[] = [
  funktionen,
  firma,
  leistungen,
  personen,
  rollen,
  anmeldung,
  adressen,
  montagekalender,
  verfuegbarkeit,
  menue,
  felder,
  texte,
  regeln,
  ablaeufe,
  fragebogen,
  mitteilungen,
  rundgang,
  zahlungen,
  claude,
  abo,
  support,
  verlauf,
  importieren,
  daten,
  rechtliches,
];
