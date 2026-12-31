import { NextRequest } from "next/server";
import {
  isSetupPart,
  SETUP_PARTS,
  type SetupPart,
} from "@com.synergy/frontend-backend-dashboard/builder/setupParts";
import { requireAdmin } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { answerSetup, putSetup } from "../../../_setup";
import { failed, notFound } from "../../../_submitWrite";

type Params = { params: { part: string } };

/** Admins only, and only while the function is switched on. */
async function open(req: NextRequest, part: string) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  // The standards for other companies have a route of their own.
  if (!isSetupPart(part) || part === "standards") return { error: notFound() };
  const { feature } = SETUP_PARTS[part];
  const off = feature && (await requireFeature(feature));
  return off ? { error: off } : { ctx: gate.ctx, part: part as SetupPart };
}

/** What the company set up: { value, version }. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await open(req, params.part);
  if ("error" in gate) return gate.error;
  try {
    return await answerSetup(gate.part);
  } catch (error) {
    return failed(error);
  }
}

/** Saves the whole part: { value, version }. */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await open(req, params.part);
  if ("error" in gate) return gate.error;
  return putSetup(req, gate.ctx, gate.part);
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
