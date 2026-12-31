import { NextRequest } from "next/server";
import {
  areaName,
  findVersion,
  type HistoryArea,
  historyAreas,
  isHistoryArea,
  listVersions,
} from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  isAreaOpen,
  restoreVersion,
} from "@com.synergy/frontend-backend-dashboard/builder/saveSetup";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { actorOf, recordArea, recordPeople } from "../../_setup";
import { failed, notFound, readJsonBody } from "../../_submitWrite";
import { refuse } from "../_settings";

const PAGE = 40;

/** Admins only, and only while „Verlauf der Einstellungen“ is on. */
async function open(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("settingsHistory");
  return off ? { error: off } : gate;
}

/**
 * What was changed in the settings, the newest first. ?area= only one part,
 * ?before=<at of the last one> the next page.
 */
async function handleGet(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    const { searchParams } = req.nextUrl;
    const area = searchParams.get("area");
    const before = new Date(searchParams.get("before") ?? "");
    const found = await listVersions(isHistoryArea(area) ? area : null, {
      limit: PAGE + 1,
      before: Number.isNaN(before.getTime()) ? null : before,
    });
    const versions = found.slice(0, PAGE);
    const ids = Array.from(new Set(versions.flatMap(({ by }) => by ?? [])));
    const people = ids.length
      ? await User.find(
          { _id: { $in: ids } },
          "firstName lastName emailAddress"
        ).lean<
          {
            _id: unknown;
            firstName?: string | null;
            lastName?: string | null;
            emailAddress?: string | null;
          }[]
        >()
      : [];
    return json({
      success: true,
      data: {
        versions,
        hasMore: found.length > PAGE,
        areas: await historyAreas(),
        people: Object.fromEntries(
          people.map(({ _id, firstName, lastName, emailAddress }) => [
            String(_id),
            [firstName, lastName].filter(Boolean).join(" ") ||
              emailAddress ||
              "",
          ])
        ),
      },
    });
  } catch (error) {
    return failed(error);
  }
}

const isOff = (area: HistoryArea) =>
  json(
    {
      success: false,
      error: `„${areaName(area)}“ ist gerade ausgeschaltet. Bitte zuerst bei „Funktionen“ einschalten.`,
      code: "FEATURE_OFF",
    },
    409
  );

/**
 * „Diese Fassung wiederherstellen“: { id, isTry }. With `isTry` it only says
 * what would change. Going back is a new version itself.
 */
async function handlePost(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const body = (await readJsonBody(req)) as {
    id?: unknown;
    isTry?: unknown;
  } | null;
  try {
    const id = typeof body?.id === "string" ? body.id : "";
    const isTry = body?.isTry === true;
    const version = await findVersion(id);
    if (!version) return notFound();
    const { area } = version;
    if (!(await isAreaOpen(area))) return isOff(area);
    const answer = await restoreVersion(id, actorOf(ctx), isTry);
    if (!answer) return notFound();
    if ("errors" in answer) return refuse(answer.errors);
    if (!isTry) {
      await recordArea(ctx, area, answer.changes, "Fassung wiederhergestellt");
      await recordPeople(ctx, answer.people);
    }
    return json({ success: true, data: { area, changes: answer.changes } });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
