import type { ProposalLine } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { ToolError } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import type { ToolContext } from "../_context";

/** The lines of a card without those that say nothing. */
export const cardLines = (
  ...lines: (ProposalLine | ProposalLine[] | null | undefined | false | "")[]
): ProposalLine[] =>
  lines
    .flat()
    .filter((line): line is ProposalLine => !!line)
    .filter(({ value, edit }) => value !== "" || !!edit);

/**
 * Which Anfrage a card is about, unless it is the one that is open. Only
 * after the tool has checked that the person may read it.
 */
export async function projectLine(
  context: Pick<ToolContext, "submitId">,
  submitId: string
): Promise<ProposalLine | null> {
  if (submitId === context.submitId) return null;
  const submit = await Submit.findById(submitId, SUBMIT_HEADING_FIELDS).lean<
    Parameters<typeof submitHeading>[0]
  >();
  return submit && { label: say("Anfrage"), value: submitHeading(submit) };
}

/** What a check of our forms says, for Claude. */
export function checked<T>(result: { value: T } | { error: string }): T {
  if ("error" in result) throw new ToolError(result.error);
  return result.value;
}
