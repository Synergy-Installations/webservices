import { NextRequest } from "next/server";
import {
  legalOverview,
  removeText,
  versionName,
} from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { recordChanges } from "../../../_audit";
import { json, requireUser } from "../../../_auth";
import { operatorRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { failed, notFound } from "../../../_submitWrite";

/** Takes a version back that nobody accepted yet. */
async function handleDelete(
  req: NextRequest,
  { params }: { params: { textId: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("legalDocuments");
  if (off) return off;
  try {
    const removed = await removeText(params.textId);
    if (!removed) return notFound();
    if (removed === "USED") {
      return json(
        {
          success: false,
          error:
            "Diese Fassung wird gebraucht oder wurde schon angenommen. Bitte stattdessen eine neue veröffentlichen.",
        },
        409
      );
    }
    await recordChanges(
      gate.ctx,
      { entityType: "legalText", entityId: removed.id },
      "delete",
      "release",
      [{ key: "Veröffentlicht", before: versionName(removed), after: null }],
      versionName(removed)
    );
    return json({ success: true, data: await legalOverview() });
  } catch (error) {
    return failed(error);
  }
}

export const DELETE = operatorRoute(handleDelete);
