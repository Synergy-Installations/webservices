import { NextRequest } from "next/server";
import { canManageOffers } from "@com.synergy/frontend-backend-dashboard/access";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { actWords } from "@com.synergy/frontend-backend-dashboard/processes/acts";
import {
  cardNeeds,
  decideCard,
  openRun,
} from "@com.synergy/frontend-backend-dashboard/processes/control";
import { projectRoute } from "../../../../../../_company";
import {
  goOnAndShow,
  noteRunChange,
  openProcessesToManage,
  processFailed,
} from "../../../../../../_processes";
import {
  badRequest,
  forbidden,
  readJsonBody,
} from "../../../../../../_submitWrite";

/**
 * { do: "yes" | "no", … }: what the assistant has proposed. With „yes“ it
 * happens in the name of whoever clicks, so they need the right for it; the
 * words of the card may come along changed.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; runId: string; cardId: string } }
) {
  const gate = await openProcessesToManage(req, params.id, [params.runId]);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const deed = isObject(body) ? body.do : null;
  if (deed !== "yes" && deed !== "no") return badRequest();
  try {
    const run = await openRun(params.runId, gate.submitId);
    if (
      deed === "yes" &&
      cardNeeds(run, params.cardId) === "offers" &&
      !canManageOffers(gate.ctx)
    ) {
      return forbidden("Dafür fehlt Ihnen das Recht „Angebote“.");
    }
    const result = await decideCard(
      run,
      params.cardId,
      deed === "yes",
      body,
      gate.ctx,
      new Date()
    );
    const act = run.cards.find(({ id }) => id === params.cardId)?.act;
    await noteRunChange(
      gate.ctx,
      run,
      `${deed === "yes" ? "Vorschlag angenommen" : "Vorschlag abgelehnt"}: ${act ? actWords(act) : ""}`
    );
    return await goOnAndShow(run, { result });
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = projectRoute(handlePost);
