import { NextRequest } from "next/server";
import { parseFunding } from "@com.synergy/frontend-backend-dashboard/adviser/funding";
import Funding, {
  type FundingInterface,
} from "@com.synergy/frontend-backend-dashboard/models/funding";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { failed, notFound, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../partners/_prices";
import { openFunding, recordFunding } from "../_funding";
import { companyRoute } from "../../_company";

type Context = { params: { fundingId: string } };

async function handlePut(req: NextRequest, { params }: Context) {
  const gate = await openFunding(req);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.fundingId)) return notFound();
  const parsed = parseFunding(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const before = await Funding.findOneAndUpdate(
      { _id: params.fundingId },
      { $set: parsed.value },
      { new: false, runValidators: true }
    ).lean<FundingInterface>();
    if (!before) return notFound();
    await recordFunding(gate.ctx, params.fundingId, before, parsed.value);
    return json({ success: true, data: { ...before, ...parsed.value } });
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Context) {
  const gate = await openFunding(req);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.fundingId)) return notFound();
  try {
    const before = await Funding.findOneAndDelete({
      _id: params.fundingId,
    }).lean<FundingInterface>();
    if (!before) return notFound();
    await recordFunding(gate.ctx, params.fundingId, before, null);
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut);
export const DELETE = companyRoute(handleDelete);
