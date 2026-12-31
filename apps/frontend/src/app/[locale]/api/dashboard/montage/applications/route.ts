import { NextRequest } from "next/server";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/montageTeamApplication";
import { parseCapabilities } from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import { requireUser } from "../../_auth";
import { requireMontageAdmin, json } from "../_auth";
import { companyRoute } from "../../_company";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Admin: list applications (default: pending first, newest first). */
async function handleGet(req: NextRequest) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;

  const status = new URL(req.url).searchParams.get("status");
  const filter =
    status && ["pending", "approved", "rejected"].includes(status)
      ? { status }
      : {};
  const applications = await MontageTeamApplication.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  return json({ success: true, data: applications });
}

/** Any logged-in user: apply to be registered as a Montageteam. */
async function handlePost(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  if (ctx.montageTeamId) {
    return json({ success: false, error: "ALREADY_MEMBER" }, 409);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ success: false, error: "invalid body" }, 400);
  }

  const companyName = str(body?.companyName, 200);
  const contactName = str(body?.contactName, 200);
  const email = str(body?.email, 200);
  const phone = str(body?.phone, 50);
  const note = str(body?.note, 2000);
  const memberCount = Number(body?.memberCount) || undefined;

  if (!companyName || !contactName || !phone || !EMAIL.test(email)) {
    return json({ success: false, error: "MISSING_FIELDS" }, 400);
  }
  if (memberCount !== undefined && (memberCount < 1 || memberCount > 100)) {
    return json({ success: false, error: "MISSING_FIELDS" }, 400);
  }
  // What the team can install (funnel "Komponenten" option uids).
  let capabilities: string[];
  try {
    capabilities = parseCapabilities(body?.capabilities);
  } catch {
    return json({ success: false, error: "MISSING_CAPABILITIES" }, 400);
  }
  if (capabilities.length === 0) {
    return json({ success: false, error: "MISSING_CAPABILITIES" }, 400);
  }

  try {
    const application = await MontageTeamApplication.create({
      userId: ctx.userId,
      dbUserId: ctx.dbUserId,
      companyName,
      contactName,
      email,
      phone,
      memberCount,
      note: note || undefined,
      capabilities,
    });
    return json({ success: true, data: application }, 201);
  } catch (error: any) {
    if (error?.code === 11000) {
      return json({ success: false, error: "ALREADY_PENDING" }, 409);
    }
    return json(
      { success: false, error: String(error?.message ?? error) },
      400
    );
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
