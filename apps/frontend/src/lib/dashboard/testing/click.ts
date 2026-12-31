/**
 * „Ausführen“ on a card, without a browser: the values the person changed go
 * into the call, and the real route of the list answers it with their login.
 */
import { isAllowedAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  applyEdits,
  PROPOSAL_HEADER,
  type ProposalDraft,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { login } from "./login";
import { routeOf } from "./proposalRoute";
import { type Person, requestOf } from "./world";

export interface Clicked {
  status: number;
  answer: any;
}

/** Null for `person`: nobody is logged in any more. */
export async function click(
  person: Person | null,
  card: ProposalDraft,
  values?: Record<string, string>
): Promise<Clicked> {
  const edited = applyEdits(card, values);
  if ("error" in edited) throw new Error(edited.error);
  const { action } = edited;
  if (!isAllowedAction(action)) throw new Error("not allowed");
  const { handlers, params } = await routeOf(action);
  const req = requestOf(person, action.path, {
    method: action.method,
    body: action.body,
    headers: { [PROPOSAL_HEADER]: "v1" },
  });
  login.current = req.headers;
  const response = await handlers[action.method](req, {
    params: { ...params, locale: "at-AT" },
  });
  return { status: response.status, answer: await response.json() };
}
