/** Talks to the assistant as one of the people of `dailyWorld.ts`. */
import { NextRequest } from "next/server";
import type { ProposalDraft } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { applyEdits } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  runTool,
  type ToolOutcome,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { toolContext } from "../../../app/[locale]/api/dashboard/assistant/_files";
import { identify } from "../../../app/[locale]/api/dashboard/assistant/_open";
import { TOOLS } from "../../../app/[locale]/api/dashboard/assistant/_tools";
import { type Person, state, type World } from "../__tests__/dailyWorld";
import { routeOf } from "./proposalRoute";

/** In the company of the operator, or in the named one. */
export type Asker = Person | [Person, string];

/** Tested in assistantCards.test.ts, for every side of a project. */
export const OLDER_PROPOSALS: readonly string[] = [
  "anfrage_anlegen",
  "angaben_ergaenzen",
  "angebotsentwurf",
  "aufgabe_aendern",
  "aufgaben_anlegen",
  "dateien_einsortieren",
  "material_eintragen",
  "nachricht_schreiben",
  "schritt_planen",
  "schritt_weiterschalten",
  "stunden_eintragen",
  "team_tauschen",
  "termin_absagen",
  "termin_antworten",
  "termin_fix_machen",
  "termin_planen",
  "termin_verschieben",
  "termin_waehlen",
  "unterlage_vorbereiten",
  "zusatzleistung_eintragen",
];

/** What a reading tool can be asked for; none: always the same. */
export const partsOf = (tool: { input: unknown }): string[] =>
  (tool.input as { shape?: { was?: { options: string[] } } }).shape?.was
    ?.options ?? [];

const NEWER = ["ueberall_suchen", "liste_hochladen", "rundgang_zeigen"];

/** The older ones stand in assistantRights.test.ts, the others beside it. */
export const isOlderReading = (tool: {
  name: string;
  input: unknown;
}): boolean => !partsOf(tool).length && !NEWER.includes(tool.name);

const ADDRESS = "https://synergie.cc/at-AT/api/dashboard/assistant";

export interface AskOptions {
  submitId?: string | null;
  /** What the person typed. */
  text?: string;
}

/**
 * Runs the tool even if the side of this person does not get it: the routes
 * behind it have to refuse on their own.
 */
export function askIn(
  world: World,
  who: Asker,
  name: string,
  input: Record<string, unknown> = {},
  { submitId = null, text = "" }: AskOptions = {}
): Promise<ToolOutcome> {
  const [person, company] = Array.isArray(who) ? who : [who, "synergie"];
  state.userId = `clerk_${person}`;
  const req = new NextRequest(
    submitId ? `${ADDRESS}?submitId=${submitId}` : ADDRESS,
    { headers: { host: "synergie.cc", "x-company": company } }
  );
  return world.in(company, async () => {
    const gate = await identify(req);
    if ("error" in gate) throw new Error(`refused: ${gate.error.status}`);
    const entry = TOOLS.find(({ tool }) => tool.name === name);
    return runTool(
      entry?.tool,
      input,
      toolContext(gate, { req, locale: "at-AT", text }),
      { ms: 20_000, hideContactData: true }
    );
  });
}

/** „Ausführen“, on the real route. */
export async function clickIn(
  world: World,
  who: Asker,
  card: ProposalDraft,
  values?: Record<string, string>
): Promise<{ status: number; body: any }> {
  const edited = applyEdits(card, values);
  if ("error" in edited) throw new Error(edited.error);
  const { action } = edited;
  const { handlers, params } = await routeOf(action);
  const { status, body } = await world.call(who, handlers as any, params, {
    method: action.method,
    ...(action.method === "DELETE" ? {} : { body: action.body }),
  });
  return { status, body };
}

/** The card at once with its click; answers what the route sent back. */
export async function doneIn(
  world: World,
  who: Asker,
  tool: string,
  input: Record<string, unknown>,
  options: AskOptions = {}
): Promise<any> {
  const { isError, text, drafts } = await askIn(
    world,
    who,
    tool,
    input,
    options
  );
  if (isError) throw new Error(`${tool}: ${text}`);
  const { status, body } = await clickIn(world, who, drafts[0]);
  if (status >= 300) throw new Error(`${tool}: ${JSON.stringify(body)}`);
  return body.data;
}
