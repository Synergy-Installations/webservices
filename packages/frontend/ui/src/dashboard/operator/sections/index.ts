import type { Section } from "../../shared/sections/section";
import { abos } from "./abos";
import { betrieb } from "./betrieb";
import { firmen } from "./firmen";
import { hilfe } from "./hilfe";
import { standards } from "./standards";
import { umsatz } from "./umsatz";

/** „Betreiber“ (/dashboard/betreiber/<key>), for the admins of SYNERGIE. */
export const OPERATOR_SECTIONS: readonly Section[] = [
  firmen,
  standards,
  abos,
  umsatz,
  hilfe,
  betrieb,
];
