import { NextRequest } from "next/server";
import {
  forgetDevice,
  isAppPlatform,
  isDeviceToken,
  saveDevice,
} from "@com.synergy/frontend-backend-dashboard/app/devices";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { limitReached } from "../../../../../lib/publicForms/responses";
import { json, requireUser } from "../../dashboard/_auth";
import { requireFeature } from "../../dashboard/_features";
import { badRequest, failed, readJsonBody } from "../../dashboard/_submitWrite";
import { companyRoute, publicRoute } from "../../dashboard/_company";

/** This phone gets the notifications of whoever is signed in on it. */
async function handlePut(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("appPush");
  if (off) return off;
  const body = await readJsonBody(req);
  if (
    !isObject(body) ||
    !isAppPlatform(body.platform) ||
    !isDeviceToken(body.token)
  ) {
    return badRequest();
  }
  try {
    const { platform, token } = body;
    await saveDevice({ dbUserId: gate.ctx.dbUserId, platform, token });
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

/** After signing out, so without a login: { token }. */
async function handleDelete(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  const limited = await limitReached("app-device", req, params.locale);
  if (limited) return limited;
  const body = await readJsonBody(req);
  const token = isObject(body) ? body.token : null;
  if (!isDeviceToken(token)) return badRequest();
  try {
    await forgetDevice(token);
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut, { always: true });
export const DELETE = publicRoute(handleDelete);
