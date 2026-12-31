import { NextRequest } from "next/server";
import {
  createConfigurator,
  findConfigurator,
  listConfigurators,
  MAX_CONFIGURATORS,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/configuratorStore";
import {
  readPvOptions,
  STANDARD_PV_OPTIONS,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import {
  configuratorAnswer,
  openConfigurators,
  parseConfiguratorName,
  recordConfigurator,
} from "../_pvConfigurators";
import { badRequest, failed, notFound, readJsonBody } from "../_submitWrite";
import { refuse } from "../settings/_settings";

/** Every own PV-Konfigurator of the company; prices only by their date. */
async function handleGet(req: NextRequest) {
  const gate = await openConfigurators(req);
  if ("error" in gate) return gate.error;
  try {
    const docs = await listConfigurators();
    return json({
      success: true,
      data: await Promise.all(docs.map(configuratorAnswer)),
    });
  } catch (error) {
    return failed(error);
  }
}

/** A new one { name }, or a copy with its price list { name, copyOf }. */
async function handlePost(req: NextRequest) {
  const gate = await openConfigurators(req);
  if ("error" in gate) return gate.error;
  try {
    const body = (await readJsonBody(req)) as {
      name?: unknown;
      copyOf?: unknown;
    } | null;
    const name = parseConfiguratorName(body?.name);
    if ("error" in name) return refuse({ name: name.error });
    const original =
      typeof body?.copyOf === "string"
        ? await findConfigurator(body.copyOf)
        : null;
    if (body?.copyOf && !original) return notFound();
    const created = await createConfigurator(
      name.value,
      original ? readPvOptions(original.options) : STANDARD_PV_OPTIONS,
      original
    );
    if (created === "full") {
      return badRequest(
        `Mehr als ${MAX_CONFIGURATORS} PV-Konfiguratoren gehen nicht. Löschen Sie bitte zuerst einen.`
      );
    }
    await recordConfigurator(gate.ctx, created, "create", [
      { key: "Name", before: null, after: created.name },
    ]);
    return json(
      { success: true, data: await configuratorAnswer(created) },
      201
    );
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
