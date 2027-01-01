import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { mayHaveHooks } from "@com.synergy/frontend-backend-dashboard/processes/hookSecret";
import {
  removeHook,
  renewHook,
} from "@com.synergy/frontend-backend-dashboard/processes/hookStore";
import { processSettings } from "@com.synergy/frontend-backend-dashboard/processes/settings";
import { linkOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { openProcessSettings, processFailed } from "../../../_processes";
import { recordArea } from "../../../_setup";
import { badRequest, notFound, readJsonBody } from "../../../_submitWrite";

/** „out“: one key for the company. „in“: an address and a key per process. */
type Asked = { kind: "in" | "out"; processId: string; name: string };

async function open(
  req: NextRequest
): Promise<(Asked & { ctx: AccessContext }) | { error: Response }> {
  const gate = await openProcessSettings(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("processWebhooks");
  if (off) return { error: off };
  const body = await readJsonBody(req);
  const kind = isObject(body) ? body.kind : null;
  if (kind === "out") return { ...gate, kind, processId: "", name: "" };
  if (kind !== "in" || !isObject(body)) return { error: badRequest() };
  const { processes } = await processSettings();
  const process = processes.find(({ id }) => id === body.processId);
  return process
    ? { ...gate, kind, processId: process.id, name: process.name }
    : { error: notFound() };
}

const keyOf = ({ kind, name }: Asked) =>
  kind === "out"
    ? "Schlüssel für ausgehende Nachrichten"
    : `Ablauf „${name}“: Adresse und Schlüssel`;

/** A new one; the old one stops working. The only answer that holds it. */
async function handlePost(req: NextRequest) {
  const asked = await open(req);
  if ("error" in asked) return asked.error;
  if (!mayHaveHooks()) {
    return json(
      {
        success: false,
        error:
          "Das ist auf diesem Server noch nicht eingerichtet. Bitte beim Betreiber melden.",
      },
      503
    );
  }
  try {
    const { address, secret } = await renewHook(
      asked.kind,
      asked.processId,
      asked.ctx.dbUserId
    );
    await recordArea(asked.ctx, "processes", [
      { key: keyOf(asked), before: null, after: "Neu erstellt" },
    ]);
    const origin = (await linkOrigin(req.nextUrl.origin)).replace(/\/+$/, "");
    return json({
      success: true,
      data: {
        address: address ? `${origin}/at-AT/api/ablauf/${address}` : "",
        secret,
      },
    });
  } catch (error) {
    return processFailed(error);
  }
}

async function handleDelete(req: NextRequest) {
  const asked = await open(req);
  if ("error" in asked) return asked.error;
  try {
    await removeHook(asked.kind, asked.processId);
    await recordArea(asked.ctx, "processes", [
      { key: keyOf(asked), before: null, after: "Entfernt" },
    ]);
    return json({ success: true });
  } catch (error) {
    return processFailed(error);
  }
}

// Only people of the company: who is there to help does not get its keys.
export const POST = companyRoute(handlePost, { ownOnly: true });
export const DELETE = companyRoute(handleDelete, { ownOnly: true });
