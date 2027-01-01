import type { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import type { AuditEntityType } from "@com.synergy/frontend-backend-dashboard/audit";
import {
  areaName,
  type Change,
  type HistoryArea,
} from "@com.synergy/frontend-backend-dashboard/builder/history";
import type { ChangedPerson } from "@com.synergy/frontend-backend-dashboard/builder/rolePeople";
import { saveSetup } from "@com.synergy/frontend-backend-dashboard/builder/saveSetup";
import type { SetupPart } from "@com.synergy/frontend-backend-dashboard/builder/setupParts";
import { readStoredSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import { recordAudit, recordChanges } from "./_audit";
import { json } from "./_auth";
import { failed, readJsonBody } from "./_submitWrite";
import { refuse } from "./settings/_settings";

/**
 * Parts of the settings have a name instead of an id. The Änderungsprotokoll
 * needs an id, so each has a fixed one here (see also settings/_settings.ts).
 */
const AREAS: Record<HistoryArea, { type: AuditEntityType; id: string }> = {
  features: { type: "settings", id: "000000000000000000000001" },
  montage: { type: "settings", id: "000000000000000000000002" },
  company: { type: "settings", id: "000000000000000000000003" },
  templates: { type: "settings", id: "000000000000000000000004" },
  calculation: { type: "settings", id: "000000000000000000000021" },
  standards: { type: "settings", id: "000000000000000000000031" },
  menu: { type: "menu", id: "000000000000000000000032" },
  customFields: { type: "customField", id: "000000000000000000000033" },
  roles: { type: "role", id: "000000000000000000000034" },
  texts: { type: "mailText", id: "000000000000000000000035" },
  automations: { type: "automation", id: "000000000000000000000036" },
  starter: { type: "settings", id: "000000000000000000000037" },
  assistant: { type: "settings", id: "000000000000000000000038" },
  forms: { type: "settings", id: "000000000000000000000039" },
  notices: { type: "settings", id: "000000000000000000000040" },
  services: { type: "settings", id: "000000000000000000000043" },
  processes: { type: "process", id: "000000000000000000000044" },
};

/** Entry in the Änderungsprotokoll for a change of a whole part. */
export const recordArea = (
  ctx: AccessContext,
  area: HistoryArea,
  changes: readonly Change[],
  /** „Fassung wiederhergestellt“ */
  note?: string
): Promise<void> =>
  recordChanges(
    ctx,
    { entityType: AREAS[area].type, entityId: AREAS[area].id },
    "update",
    "setting",
    changes,
    note ? `${areaName(area)} – ${note}` : areaName(area)
  );

/** People whose rights changed along with their role. */
export async function recordPeople(
  ctx: AccessContext,
  people: readonly ChangedPerson[] = []
): Promise<void> {
  for (const { userId, before, after } of people) {
    await recordAudit(
      ctx,
      { entityType: "user", entityId: userId },
      "update",
      { accessRights: before },
      { accessRights: after }
    );
  }
}

export const actorOf = (ctx: AccessContext) => ({
  dbUserId: ctx.dbUserId,
  accessRights: ctx.accessRights,
});

export async function answerSetup(part: SetupPart): Promise<Response> {
  return json({ success: true, data: await readStoredSetup(part) });
}

const CHANGED_MEANWHILE =
  "Jemand hat das gerade gespeichert. Laden Sie die Seite neu, damit nichts verloren geht. Ihre Änderungen sind noch nicht gespeichert.";

/** Saves a part: { value, version }. The route has checked who it is. */
export async function putSetup(
  req: NextRequest,
  ctx: AccessContext,
  part: SetupPart
): Promise<Response> {
  const body = (await readJsonBody(req)) as {
    value?: unknown;
    version?: unknown;
  } | null;
  try {
    const answer = await saveSetup(part, body?.value, {
      version: typeof body?.version === "number" ? body.version : -1,
      actor: actorOf(ctx),
    });
    if ("errors" in answer) return refuse(answer.errors);
    if ("conflict" in answer) {
      return json(
        { success: false, error: CHANGED_MEANWHILE, code: "CHANGED" },
        409
      );
    }
    const { value, version, changes, people } = answer.saved;
    await recordArea(ctx, part, changes);
    await recordPeople(ctx, people);
    return json({ success: true, data: { value, version } });
  } catch (error) {
    return failed(error);
  }
}
