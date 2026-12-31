import { NextRequest } from "next/server";
import {
  SEARCH_KINDS,
  SEARCH_LIMITS,
  type SearchAnswer,
  type SearchKind,
} from "@com.synergy/frontend-backend-dashboard/daily/search";
import { refreshIndex } from "@com.synergy/frontend-backend-dashboard/daily/searchIndex";
import { findEverywhere } from "@com.synergy/frontend-backend-dashboard/daily/searchStore";
import { getClerkEmailAddresses, json, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { readableSubmitsFilter } from "../_readableSubmits";
import { badRequest, failed } from "../_submitWrite";
import { companyRoute } from "../_company";

const isKind = (value: string | null): value is SearchKind =>
  !!value && value in SEARCH_KINDS;

/**
 * GET ?q=…&kind=…: what the person may see and has these words, in the
 * company they work in. Projects that changed are put into the index first,
 * as many as fit into a moment; `pending` says how many are left.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("globalSearch");
  if (off) return off;
  const { ctx } = gate;
  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("q") ?? "").trim();
  if (
    query.length < SEARCH_LIMITS.query ||
    query.length > SEARCH_LIMITS.queryLength
  ) {
    return badRequest("Bitte mindestens zwei Zeichen eingeben.");
  }
  const kind = searchParams.get("kind");
  try {
    let addresses: Promise<string[]> | null = null;
    const getEmailAddresses = () =>
      (addresses ??= getClerkEmailAddresses(ctx.userId));
    const readable = await readableSubmitsFilter(ctx, getEmailAddresses);
    const { pending } = await refreshIndex(readable);
    const found = await findEverywhere(
      { ctx, readable, getEmailAddresses },
      query,
      isKind(kind) ? kind : null
    );
    return json({
      success: true,
      data: { ...found, pending } satisfies SearchAnswer,
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "search" });
