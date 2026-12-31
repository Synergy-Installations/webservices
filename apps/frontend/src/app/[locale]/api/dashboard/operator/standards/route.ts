import { NextRequest } from "next/server";
import { requireUser } from "../../_auth";
import { operatorRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { answerSetup, putSetup } from "../../_setup";
import { failed } from "../../_submitWrite";

/** What each kind of company starts with, and what is locked for it. */
async function handleGet() {
  const off = await requireFeature("companies");
  if (off) return off;
  try {
    return await answerSetup("standards");
  } catch (error) {
    return failed(error);
  }
}

async function handlePut(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("companies");
  if (off) return off;
  return putSetup(req, gate.ctx, "standards");
}

export const GET = operatorRoute(handleGet);
export const PUT = operatorRoute(handlePut);
