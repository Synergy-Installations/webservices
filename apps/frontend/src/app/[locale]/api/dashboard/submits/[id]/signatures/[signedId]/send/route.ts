import { NextRequest } from "next/server";
import { finishSigned } from "@com.synergy/frontend-backend-dashboard/documents/finishSigned";
import { findSigned } from "@com.synergy/frontend-backend-dashboard/documents/signatureStore";
import { projectRoute } from "../../../../../_company";
import { failed, forbidden, notFound } from "../../../../../_submitWrite";
import {
  answerWithSignatures,
  finishInput,
  mayWrite,
  openSignatures,
} from "../../_signatures";

export const maxDuration = 60;

/** PDF, Abschlussmappe and mails once more, if something did not work. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string; id: string; signedId: string } }
) {
  const gate = await openSignatures(req, params.id, [params.signedId]);
  if ("error" in gate) return gate.error;
  if (!mayWrite(gate)) return forbidden();
  try {
    const signed = await findSigned(gate.submitId, params.signedId);
    if (!signed) return notFound();
    const problems = await finishSigned(
      signed,
      await finishInput(req, gate, params.locale)
    );
    return await answerWithSignatures(gate, { problems });
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost, { costs: "mail" });
