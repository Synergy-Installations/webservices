import { NextRequest } from "next/server";
import { audienceOf } from "@com.synergy/frontend-backend-dashboard/builder/audiences";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import {
  occasionsFor,
  readNoticeSettings,
  updatesFor,
} from "@com.synergy/frontend-backend-dashboard/daily/notices";
import {
  ownSettings,
  projectNames,
  saveOwnSettings,
} from "@com.synergy/frontend-backend-dashboard/daily/noticeStore";
import { digestTime } from "@com.synergy/frontend-backend-dashboard/daily/notify";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { openNotices } from "../../notices/_notices";

type Gate = Exclude<
  Awaited<ReturnType<typeof openNotices>>,
  { error: unknown }
>;

async function answer({ ctx, readable }: Gate): Promise<Response> {
  const [settings, standards, digest] = await Promise.all([
    ownSettings(ctx.dbUserId),
    loadSetup("notices"),
    digestTime(),
  ]);
  const names = await projectNames(settings.muted, await readable());
  const [hasRequests, hasProgress, progress] = await Promise.all([
    isFeatureOn("customerRequests"),
    isFeatureOn("customerProgress"),
    featureConfig("customerProgress"),
  ]);
  const audience = audienceOf(ctx);
  return json({
    success: true,
    data: {
      settings,
      standards,
      digest,
      occasions: occasionsFor(audience, (feature) =>
        feature === "customerProgress" ? hasProgress : hasRequests
      ),
      // How much customers hear of their project; null: the list above says it.
      updates:
        hasProgress && audience.base === "customer"
          ? updatesFor(settings.updates, progress)
          : null,
      muted: settings.muted
        .filter((id) => names.has(id))
        .map((id) => ({ id, name: names.get(id) })),
    },
  });
}

/** What this person wants to be told, and how. */
async function handleGet(req: NextRequest) {
  const gate = await openNotices(req);
  if ("error" in gate) return gate.error;
  try {
    return await answer(gate);
  } catch (error) {
    return failed(error);
  }
}

async function handlePut(req: NextRequest) {
  const gate = await openNotices(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  try {
    await saveOwnSettings(gate.ctx.dbUserId, readNoticeSettings(body));
    return await answer(gate);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
