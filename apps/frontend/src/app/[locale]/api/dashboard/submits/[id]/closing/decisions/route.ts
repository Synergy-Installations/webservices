import { NextRequest } from "next/server";
import { canManageOffers } from "@com.synergy/frontend-backend-dashboard/access";
import { loadComparison } from "@com.synergy/frontend-backend-dashboard/closing/closingData";
import { saveDecisions } from "@com.synergy/frontend-backend-dashboard/closing/closingStore";
import {
  choiceLabels,
  parseDecisions,
} from "@com.synergy/frontend-backend-dashboard/closing/comparison";
import { recordChanges } from "../../../../_audit";
import { openOrder } from "../../../../_order";
import { badRequest, forbidden, readJsonBody } from "../../../../_submitWrite";
import { answerWithClosing, closingFailed } from "../_closing";
import { projectRoute } from "../../../../_company";

/** { decisions: [{ key, basis, choice, reason }] }: what is invoiced. */
async function handlePut(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openOrder(req, params.id, "projectClosing", ["office"]);
  if ("error" in gate) return gate.error;
  const { submitId, ctx } = gate;
  if (!canManageOffers(ctx)) {
    return forbidden("Dafür fehlt das Recht „Angebote und Preise“.");
  }
  const body = await readJsonBody(req);
  try {
    const { rows } = await loadComparison(submitId);
    const parsed = parseDecisions(body, rows);
    if ("error" in parsed) return badRequest(parsed.error);
    const at = new Date();
    await saveDecisions(
      submitId,
      parsed.value.map((decision) => ({ ...decision, by: ctx.dbUserId, at }))
    );
    await recordChanges(
      ctx,
      { entityType: "invoice", entityId: submitId, submitId },
      "update",
      "value",
      parsed.value.flatMap(({ key, choice, reason }) => {
        const row = rows.find((entry) => entry.key === key);
        return row
          ? [
              {
                key: row.name,
                before: row.decision
                  ? choiceLabels(row)[row.decision.choice]
                  : null,
                after: `${choiceLabels(row)[choice]}: ${reason}`,
              },
            ]
          : [];
      }),
      "Vergleich mit dem Angebot"
    );
    return await answerWithClosing(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const PUT = projectRoute(handlePut);
