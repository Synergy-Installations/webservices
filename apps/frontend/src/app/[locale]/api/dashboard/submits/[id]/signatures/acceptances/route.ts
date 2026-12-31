import { NextRequest } from "next/server";
import { parseAcceptance } from "@com.synergy/frontend-backend-dashboard/documents/acceptance";
import { createAcceptance } from "@com.synergy/frontend-backend-dashboard/documents/signatureStore";
import { failed, readJsonBody } from "../../../../_submitWrite";
import { projectRoute } from "../../../../_company";
import { refuse } from "../../../../partners/_prices";
import { answerWithSignatures, openAcceptance } from "../_signatures";

/** A new Abnahmeprotokoll; it may still be incomplete. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const opened = await openAcceptance(req, params);
  if ("error" in opened) return opened.error;
  const { gate } = opened;
  const parsed = parseAcceptance(await readJsonBody(req), gate.submitId);
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const acceptanceId = await createAcceptance(
      gate.submitId,
      parsed.value,
      gate.ctx.dbUserId
    );
    return await answerWithSignatures(gate, { acceptanceId }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost);
