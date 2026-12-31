import { NextRequest } from "next/server";
import { parseFunding } from "@com.synergy/frontend-backend-dashboard/adviser/funding";
import Funding, {
  type FundingInterface,
} from "@com.synergy/frontend-backend-dashboard/models/funding";
import { json } from "../_auth";
import { failed, readJsonBody } from "../_submitWrite";
import { refuse } from "../partners/_prices";
import { openFunding, recordFunding } from "./_funding";
import { companyRoute } from "../_company";

/** Funding for the Berater on the website, also expired and unreleased. */
async function handleGet(req: NextRequest) {
  const gate = await openFunding(req);
  if ("error" in gate) return gate.error;
  try {
    const entries = await Funding.find({})
      .sort({ agency: 1, measure: 1 })
      .lean<FundingInterface[]>();
    return json({ success: true, data: entries });
  } catch (error) {
    return failed(error);
  }
}

async function handlePost(req: NextRequest) {
  const gate = await openFunding(req);
  if ("error" in gate) return gate.error;
  const parsed = parseFunding(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const entry = await Funding.create(parsed.value);
    await recordFunding(gate.ctx, String(entry._id), null, parsed.value);
    return json({ success: true, data: entry }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
