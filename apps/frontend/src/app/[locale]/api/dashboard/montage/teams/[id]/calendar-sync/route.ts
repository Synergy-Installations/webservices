import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import { canManageTeamBlocks } from "@com.synergy/frontend-backend-dashboard/access";
import {
  ExternalCalendarError,
  ensureIcsToken,
  normalizeCalendarUrl,
  rotateIcsToken,
  syncTeamExternalCalendar,
} from "@com.synergy/frontend-backend-dashboard/montageExternalCalendar";
import { requireMontageViewer, json } from "../../../_auth";
import { companyRoute } from "../../../../_company";

type Params = { params: { id: string; locale: string } };

async function gate(req: NextRequest, id: string) {
  const g = await requireMontageViewer(req);
  if ("error" in g) return g;
  if (!isValidObjectId(id)) {
    return { error: json({ success: false, error: "Not found" }, 404) };
  }
  if (!canManageTeamBlocks(g.ctx, id)) {
    return { error: json({ success: false, error: "Forbidden" }, 403) };
  }
  return g;
}

async function status(req: NextRequest, id: string, locale: string) {
  const token = await ensureIcsToken(id);
  const team = await Team.findById(id)
    .select({
      name: 1,
      externalCalendarUrl: 1,
      externalAllDayOnly: 1,
      externalSyncedAt: 1,
      externalSyncError: 1,
      externalSyncConflicts: 1,
    })
    .lean<any>();
  return {
    teamId: id,
    teamName: team?.name,
    feedUrl: `${req.nextUrl.origin}/${locale || "at-AT"}/api/montage/ics/${token}.ics`,
    externalCalendarUrl: team?.externalCalendarUrl ?? null,
    externalAllDayOnly: team?.externalAllDayOnly !== false,
    externalSyncedAt: team?.externalSyncedAt ?? null,
    externalSyncError: team?.externalSyncError ?? null,
    externalSyncConflicts: team?.externalSyncConflicts ?? [],
  };
}

/** Feed URL + import settings/status of the team (admin or own team). */
async function handleGet(req: NextRequest, { params }: Params) {
  const g = await gate(req, params.id);
  if ("error" in g) return g.error;
  try {
    return json({
      success: true,
      data: await status(req, params.id, params.locale),
    });
  } catch {
    return json({ success: false, error: "Not found" }, 404);
  }
}

/** Save the import settings. Body: { externalCalendarUrl?, externalAllDayOnly? } */
async function handlePatch(req: NextRequest, { params }: Params) {
  const g = await gate(req, params.id);
  if ("error" in g) return g.error;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return json({ success: false, error: "invalid body" }, 400);
  }

  const update: Record<string, unknown> = {};
  if (body.externalCalendarUrl !== undefined) {
    const raw =
      typeof body.externalCalendarUrl === "string"
        ? body.externalCalendarUrl.trim()
        : "";
    if (!raw) {
      update.externalCalendarUrl = null;
    } else {
      try {
        if (raw.length > 2000) throw new ExternalCalendarError("INVALID_URL");
        update.externalCalendarUrl = normalizeCalendarUrl(raw);
      } catch (e: any) {
        return json({ success: false, error: e?.code ?? "INVALID_URL" }, 400);
      }
    }
    update.externalSyncError = null;
  }
  if (typeof body.externalAllDayOnly === "boolean") {
    update.externalAllDayOnly = body.externalAllDayOnly;
  }
  if (Object.keys(update).length === 0) {
    return json({ success: false, error: "nothing to update" }, 400);
  }
  await Team.updateOne({ _id: params.id }, { $set: update });

  // Apply right away so the user sees the effect (or the error) immediately.
  let syncError: string | null = null;
  try {
    await syncTeamExternalCalendar(params.id);
  } catch (e: any) {
    syncError = e?.code ?? "FETCH_FAILED";
  }
  return json({
    success: true,
    data: { ...(await status(req, params.id, params.locale)), syncError },
  });
}

/** Actions. Body: { action: "sync" | "rotate" } */
async function handlePost(req: NextRequest, { params }: Params) {
  const g = await gate(req, params.id);
  if ("error" in g) return g.error;

  const body = await req.json().catch(() => ({}));
  if (body?.action === "rotate") {
    await rotateIcsToken(params.id);
  } else if (body?.action === "sync") {
    try {
      await syncTeamExternalCalendar(params.id);
    } catch (e: any) {
      return json(
        {
          success: false,
          error: e?.code ?? "FETCH_FAILED",
          data: await status(req, params.id, params.locale),
        },
        502
      );
    }
  } else {
    return json({ success: false, error: "unknown action" }, 400);
  }
  return json({
    success: true,
    data: await status(req, params.id, params.locale),
  });
}

export const GET = companyRoute(handleGet);
export const PATCH = companyRoute(handlePatch);
export const POST = companyRoute(handlePost);
