import { NextRequest } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import {
  isLoginSecret,
  LOGIN_TICKET_SECONDS,
} from "@com.synergy/frontend-backend-dashboard/app/loginCode";
import { takeLoginCode } from "@com.synergy/frontend-backend-dashboard/app/loginCodes";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { limitReached } from "../../../../../../lib/publicForms/responses";
import { json } from "../../../dashboard/_auth";
import { requireFeature } from "../../../dashboard/_features";
import { badRequest, readJsonBody } from "../../../dashboard/_submitWrite";
import { publicRoute } from "../../../dashboard/_company";

/**
 * The app trades the code from the browser and its own secret for a sign-in
 * ticket: { code, verifier } → { ticket }. Without a login: this is one. The
 * answer never says what was wrong, and nothing of it goes to the log.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  const off = await requireFeature("appSignIn");
  if (off) return off;
  const limited = await limitReached("app-login", req, params.locale);
  if (limited) return limited;
  const body = await readJsonBody(req);
  const { code, verifier } = isObject(body)
    ? body
    : { code: null, verifier: null };
  if (!isLoginSecret(code) || !isLoginSecret(verifier)) return badRequest();
  try {
    const userId = await takeLoginCode({ code, verifier });
    if (!userId) {
      return json({ success: false, error: "LOGIN_EXPIRED" }, 403);
    }
    const client = await clerkClient();
    const { token: ticket } = await client.signInTokens.createSignInToken({
      userId,
      expiresInSeconds: LOGIN_TICKET_SECONDS,
    });
    const answer = json({ success: true, data: { ticket } });
    answer.headers.set("Cache-Control", "no-store");
    return answer;
  } catch (error) {
    // The error may carry the request: only its kind is written down.
    console.error("APP_LOGIN_FAILED", (error as Error)?.name);
    return json({ success: false, error: "LOGIN_FAILED" }, 500);
  }
}

export const POST = publicRoute(handlePost);
