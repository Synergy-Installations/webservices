import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";
import { countContents } from "@com.synergy/frontend-backend-dashboard/submitContentStore";
import { json, requireAdmin } from "../../../_auth";
import { projectRoute } from "../../../_company";
import { failed, notFound } from "../../../_submitWrite";

/** What would go if the Anfrage was deleted; for those who may do that. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  if (!isValidObjectId(params.id)) return notFound();
  try {
    return json({ success: true, data: await countContents(params.id) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
