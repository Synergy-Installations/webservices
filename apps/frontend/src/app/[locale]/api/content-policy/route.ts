import type { NextRequest } from "next/server";
import { noteOperations } from "@com.synergy/frontend-backend-dashboard/operations/notes";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { readPolicyReport } from "../../../../lib/contentPolicy";
import { publicRoute } from "../dashboard/_company";

/** Far above what a browser sends. */
const MAX_CHARS = 20_000;

/**
 * Browsers say here what a page wanted to load and the content policy
 * (lib/contentPolicy.ts) does not allow. Only the rule and the host are
 * kept, for „Betrieb“; never the address of the page.
 */
async function handlePost(req: NextRequest) {
  const { allowed } = await checkRateLimit("content-policy", req.headers);
  const text = allowed ? await req.text().catch(() => "") : "";
  const name = text.length <= MAX_CHARS ? readPolicyReport(text) : null;
  if (name) await noteOperations([{ kind: "policy", name }]);
  return new Response(null, { status: 204 });
}

export const POST = publicRoute(handlePost);
