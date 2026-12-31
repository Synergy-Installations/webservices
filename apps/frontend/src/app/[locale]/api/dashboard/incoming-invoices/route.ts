import { NextRequest } from "next/server";
import { companyRoute } from "../_company";
import { failed } from "../_submitWrite";
import { answerIncoming, openIncoming } from "./_incoming";

/** „Eingangsrechnungen“: what Subfirmen sent, the newest first. */
async function handleGet(req: NextRequest) {
  const gate = await openIncoming(req);
  if ("error" in gate) return gate.error;
  try {
    return await answerIncoming(gate.ctx);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
