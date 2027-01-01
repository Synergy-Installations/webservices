import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import {
  MAX_HOOK_BYTES,
  receiveHook,
} from "@com.synergy/frontend-backend-dashboard/processes/receiveHook";
import { withoutCompany } from "../../../../../lib/company";

export const maxDuration = 60;

const answer = (status: number, body: object, retryAfter?: number) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
    },
  });

/**
 * Another program starts an „Ablauf“. No login: the secret address says
 * which one, and the key or the signature that the program may. Which
 * company it is comes from the address alone.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    await dbConnect();
    // Said to be too long: not even read.
    if (Number(req.headers.get("content-length") ?? 0) > MAX_HOOK_BYTES) {
      return answer(413, { success: false, error: "Höchstens 64 KB." });
    }
    const { status, body, retryAfter } = await receiveHook(
      params.token,
      req.headers,
      await req.text()
    );
    return answer(status, body, retryAfter);
  } catch (error) {
    console.error("PROCESS_HOOK_FAILED", error);
    return answer(500, { success: false });
  }
}

export const POST = withoutCompany("webhook", handlePost);
