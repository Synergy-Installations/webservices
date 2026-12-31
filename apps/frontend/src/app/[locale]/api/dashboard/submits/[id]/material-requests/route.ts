import { NextRequest } from "next/server";
import { loadMaterialLines } from "@com.synergy/frontend-backend-dashboard/material/billOfMaterialsStore";
import { parseNewRequests } from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import {
  createRequests,
  requestsOfSubmit,
} from "@com.synergy/frontend-backend-dashboard/material/materialRequestStore";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { json } from "../../../_auth";
import { readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../../partners/_prices";
import { customerOf, openRequests, requestFailed } from "./_requests";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string } };

/** Requests to dealers for this Anfrage, and the place to offer for them. */
async function handleGet(req: NextRequest, { params }: Params) {
  const opened = await openRequests(req, params.id, "read");
  if ("error" in opened) return opened.error;
  try {
    const [requests, { place }, material] = await Promise.all([
      requestsOfSubmit(params.id),
      customerOf(params.id),
      loadMaterialLines(params.id),
    ]);
    return json({ success: true, data: { requests, place, material } });
  } catch (error) {
    return requestFailed(error);
  }
}

/** { lines, partnerIds }: one draft per dealer. */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await openRequests(req, params.id, "write");
  if ("error" in opened) return opened.error;
  const parsed = parseNewRequests(await readJsonBody(req));
  if ("errors" in parsed) {
    return refuse(parsed.errors, Object.values(parsed.errors)[0]);
  }
  try {
    const requests = await createRequests(
      params.id,
      parsed.value,
      personAuthor(opened.gate.ctx)
    );
    return json({ success: true, data: requests }, 201);
  } catch (error) {
    return requestFailed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
