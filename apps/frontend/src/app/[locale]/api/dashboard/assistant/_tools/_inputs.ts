import { z } from "zod";

/** What the tools are asked for, described once for Claude. */
export const id = (what: string) =>
  z
    .string()
    .regex(/^[0-9a-f]{24}$/i, "Das ist keine Kennung.")
    .describe(what);

export const anfrage = id(
  "Kennung der Anfrage aus anfragen_suchen. Ohne Angabe: die offene Anfrage."
).optional();

export const day = (what: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Bitte als JJJJ-MM-TT.")
    .describe(`${what} (JJJJ-MM-TT)`);
