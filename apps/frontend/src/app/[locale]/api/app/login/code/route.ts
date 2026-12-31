import { NextRequest } from "next/server";
import { isLoginSecret } from "@com.synergy/frontend-backend-dashboard/app/loginCode";
import { createLoginCode } from "@com.synergy/frontend-backend-dashboard/app/loginCodes";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { requireUser, json } from "../../../dashboard/_auth";
import { requireFeature } from "../../../dashboard/_features";
import {
  badRequest,
  failed,
  readJsonBody,
} from "../../../dashboard/_submitWrite";
import { companyRoute } from "../../../dashboard/_company";

/**
 * „In der App weiter“ in the browser: { challenge } → { code }. The code is
 * for the account that is signed in here and only useful to the app that made
 * the challenge.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("appSignIn");
  if (off) return off;
  const body = await readJsonBody(req);
  const challenge = isObject(body) ? body.challenge : null;
  if (!isLoginSecret(challenge)) return badRequest();
  try {
    const code = await createLoginCode({
      clerkUserId: gate.ctx.userId,
      challenge,
    });
    return json({ success: true, data: { code } }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { always: true });
