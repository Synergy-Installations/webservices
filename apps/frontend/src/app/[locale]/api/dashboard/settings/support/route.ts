import { NextRequest } from "next/server";
import { parseSupportGrant } from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import {
  endSupport,
  listSupport,
  runningSupport,
} from "@com.synergy/frontend-backend-dashboard/companies/supportStore";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";
import { letSupportIn, recordSupport } from "./_support";

/** „Zugang für Hilfe“: whether SYNERGIE may look into this company. */
async function answer() {
  const [running, before] = await Promise.all([
    runningSupport(),
    listSupport(),
  ]);
  const users = await User.find(
    { _id: { $in: before.map(({ grantedBy }) => grantedBy) } },
    "firstName lastName emailAddress"
  ).lean<
    {
      _id: unknown;
      firstName?: string | null;
      lastName?: string | null;
      emailAddress?: string;
    }[]
  >();
  const names = new Map(
    users.map((user) => [
      String(user._id),
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
        user.emailAddress ||
        "",
    ])
  );
  return json({
    success: true,
    data: {
      running,
      before: before.map((entry) => ({
        id: String(entry._id),
        level: entry.level,
        from: entry.createdAt,
        until: entry.endedAt ?? entry.until,
        grantedBy: names.get(String(entry.grantedBy)) ?? "",
      })),
    },
  });
}

async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("supportAccess");
  if (off) return off;
  try {
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

/** Lets SYNERGIE in: `{ days: 1 | 3 | 7, level: "read" | "write" }`. */
async function handlePost(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const off = await requireFeature("supportAccess");
  if (off) return off;
  // SYNERGIE does not have to let itself in.
  if (ctx.isOperator) return json({ success: false, error: "Not found" }, 404);
  const parsed = parseSupportGrant(await readJsonBody(req), new Date());
  if ("error" in parsed) {
    return json({ success: false, error: parsed.error }, 400);
  }
  try {
    await letSupportIn(ctx, parsed.value);
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

/**
 * Ends it at once. Works in every state of the company and also when the
 * function was switched off meanwhile: closing the door is always possible.
 */
async function handleDelete(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    const running = await runningSupport();
    if (await endSupport()) {
      if (running) {
        await recordSupport(gate.ctx, running, "ended");
      }
    }
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  ownOnly: true,
});
export const DELETE = companyRoute(handleDelete, {
  always: true,
  ownOnly: true,
});
