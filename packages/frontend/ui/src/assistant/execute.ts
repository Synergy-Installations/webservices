/** Carries out a card: the only place where a proposal changes something. */
import {
  isAllowedAction,
  type ProposalAction,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  type AssistantProposal,
  PROPOSAL_HEADER,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { asShownHere } from "@com.synergy/frontend-backend-dashboard/billing/planHint";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { companyFetch } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";

const NO_CONNECTION =
  "Keine Verbindung. Bitte auf der Seite nachsehen, ob es geklappt hat.";
const BY_STATUS: Record<number, string> = {
  401: "Dafür fehlt Ihnen das Recht, oder Sie sind nicht mehr angemeldet.",
  403: "Dafür fehlt Ihnen das Recht.",
  404: "Das gibt es nicht mehr.",
  409: "Der Stand hat sich inzwischen geändert. Bitte auf der Seite nachsehen.",
};

/** Some routes answer with a sentence for people, others with a code. */
const isSentence = (value: unknown): value is string =>
  typeof value === "string" && /^[A-ZÄÖÜ„“].* .*[.!?]$/.test(value);

export type ExecutionResult =
  /** `data`: what the route answers, for a link to what is new. */
  | { ok: true; data?: unknown }
  /** `isPartly`: something has changed nevertheless, the page has to know. */
  | { ok: false; reason: string; isPartly?: true };

/**
 * Some routes store what was asked and then say what did not work, mostly
 * that a mail did not go out. The person has to read that.
 */
function problemIn(data: unknown): string | null {
  if (!isObject(data)) return null;
  const { problem, problems, mailSent, message } = data;
  const said = [
    problem,
    ...(Array.isArray(problems) ? problems : []),
    mailSent === false ? message : null,
  ];
  return said.find(isSentence) ?? null;
}

/**
 * Calls the route of a card with the login of the person. Anything that is
 * not on the fixed list is refused here once more.
 */
export async function executeProposal(
  { id, action }: { id: AssistantProposal["id"]; action: ProposalAction },
  send: typeof fetch = companyFetch
): Promise<ExecutionResult> {
  if (!isAllowedAction(action)) {
    return { ok: false, reason: "Das lässt sich hier nicht ausführen." };
  }
  let response: Response;
  try {
    response = await send(action.path, {
      method: action.method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", [PROPOSAL_HEADER]: id },
      body: JSON.stringify(action.body),
    });
  } catch {
    return { ok: false, reason: NO_CONNECTION };
  }
  const answer = asShownHere(await response.json().catch(() => null));
  if (response.ok && answer?.success !== false) {
    const problem = problemIn(answer?.data);
    return problem
      ? { ok: false, reason: problem, isPartly: true }
      : { ok: true, data: answer?.data };
  }
  return {
    ok: false,
    // Beside a code there may be a sentence: which equipment is taken when.
    reason:
      [answer?.error, answer?.message].find(isSentence) ??
      BY_STATUS[response.status] ??
      "Das hat nicht geklappt. Bitte noch einmal versuchen.",
  };
}
