/** Runs a tool of the assistant as one of the people of `world.ts`. */
import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import {
  type AssistantEvent,
  eventParser,
} from "@com.synergy/frontend-backend-dashboard/assistant/events";
import {
  runTool,
  type ToolOutcome,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type { ToolContext } from "../../../app/[locale]/api/dashboard/assistant/_context";
import { toolContext } from "../../../app/[locale]/api/dashboard/assistant/_files";
import { identify } from "../../../app/[locale]/api/dashboard/assistant/_open";
import {
  TOOLS,
  toolsFor,
} from "../../../app/[locale]/api/dashboard/assistant/_tools";
import { IDS, type Person, requestOf } from "./world";

const ADDRESS = "/api/dashboard/assistant";

/** In the conversation of the Anfrage, or outside of any for null. */
export async function contextOf(
  person: Person,
  submitId: string | null = IDS.submit,
  text = ""
): Promise<ToolContext> {
  const req = requestOf(
    person,
    submitId ? `${ADDRESS}?submitId=${submitId}` : ADDRESS
  );
  const gate = await identify(req);
  if ("error" in gate) throw new Error(`refused: ${gate.error.status}`);
  return toolContext(gate, { req, locale: "at-AT", text });
}

/**
 * The same as in a conversation. `anyRole` also runs tools the side does not
 * get: the routes behind them have to refuse on their own.
 */
export async function runAs(
  person: Person,
  name: string,
  input: Record<string, unknown> = {},
  options: {
    submitId?: string | null;
    text?: string;
    anyRole?: OrderRole | true;
  } = {}
): Promise<ToolOutcome> {
  const context = await contextOf(person, options.submitId, options.text);
  const tools = options.anyRole
    ? TOOLS.map(({ tool }) => tool)
    : toolsFor(context.role);
  return runTool(
    tools.find((tool) => tool.name === name),
    input,
    context,
    { ms: 20_000, hideContactData: true }
  );
}

/** The answer of the conversation as a list of events. */
export async function eventsOf(response: Response): Promise<AssistantEvent[]> {
  const events: AssistantEvent[] = [];
  eventParser((event) => events.push(event))(await response.text());
  return events;
}
