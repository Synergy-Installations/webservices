import { NextRequest } from "next/server";
import { failed } from "../../../_submitWrite";
import { projectRoute } from "../../../_company";
import { answerWithSignatures, openSignatures } from "./_signatures";

/** What is signed, and for the company the Abnahmeprotokolle in progress. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSignatures(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    return await answerWithSignatures(gate);
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true });
