import { clerkClient } from "@clerk/nextjs/server";
import { NextRequest } from "next/server";
import {
  isLanguage,
  parseProfile,
  type PersonalProfile,
} from "@com.synergy/frontend-backend-dashboard/portal/personal";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { json, loadDbUser, requireUser } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

const profileOf = (user: any): PersonalProfile => ({
  firstName: user?.firstName ?? "",
  lastName: user?.lastName ?? "",
  phone: user?.phoneNumber ?? "",
  language: isLanguage(user?.language) ? user.language : null,
});

async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("personalProfile");
  if (off) return off;
  try {
    return json({
      success: true,
      data: profileOf(await loadDbUser(gate.ctx.userId)),
    });
  } catch (error) {
    return failed(error);
  }
}

/** The own name, phone number and language; never anybody else's. */
async function handlePut(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("personalProfile");
  if (off) return off;
  const parsed = parseProfile(await req.json().catch(() => null));
  if ("errors" in parsed) return refuse(parsed.errors as never);
  const { firstName, lastName, phone, language } = parsed.value;
  const name = {
    ...(firstName === undefined ? {} : { firstName }),
    ...(lastName === undefined ? {} : { lastName }),
  };
  try {
    // First where the login has it: its next message would bring the old
    // name back.
    if (Object.keys(name).length) {
      const client = await clerkClient();
      await client.users.updateUser(gate.ctx.userId, name);
    }
    const user = await User.findOneAndUpdate(
      { createdUserAuthId: gate.ctx.userId },
      {
        $set: {
          ...name,
          ...(phone === undefined ? {} : { phoneNumber: phone || null }),
          ...(language ? { language } : {}),
        },
      },
      { new: true }
    ).lean<any>();
    return json({ success: true, data: profileOf(user) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut, { inReadOnly: true });
