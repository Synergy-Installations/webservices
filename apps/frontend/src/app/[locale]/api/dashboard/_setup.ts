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
import { settingId } from "./_settingIds";
import { failed, readJsonBody } from "./_submitWrite";
import { refuse } from "./settings/_settings";

/** What a part of the settings is called in the Änderungsprotokoll. */
const TYPES: Partial<Record<HistoryArea, AuditEntityType>> = {
  menu: "menu",
  customFields: "customField",
  roles: "role",
  texts: "mailText",
  automations: "automation",
  processes: "process",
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
    { entityType: TYPES[area] ?? "settings", entityId: settingId(area) },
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
