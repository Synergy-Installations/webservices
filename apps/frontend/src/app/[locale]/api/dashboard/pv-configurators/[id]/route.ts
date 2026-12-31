import { NextRequest } from "next/server";
import {
  deleteConfigurator,
  saveConfigurator,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/configuratorStore";
import {
  parsePvOptions,
  readPvOptions,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import {
  configuratorAnswer,
  openConfigurator,
  parseConfiguratorName,
  recordConfigurator,
} from "../../_pvConfigurators";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

type Params = { params: { id: string } };

/** For the Änderungsprotokoll: the parts as somebody knows them. */
const PARTS = {
  countries: "Länder",
  regions: "Gebiet",
  modules: "Module",
  storage: "Speicher",
  extras: "Zusatzleistungen",
  prices: "Preisanzeige",
  assumptions: "Annahmen",
  texts: "Texte",
} as const;

async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openConfigurator(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    return json({
      success: true,
      data: await configuratorAnswer(gate.configurator),
    });
  } catch (error) {
    return failed(error);
  }
}

/** { version, name, options }. Holds at once wherever it is shown. */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await openConfigurator(req, params.id);
  if ("error" in gate) return gate.error;
  const { ctx, configurator: before } = gate;
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    if (typeof body?.version !== "number") return badRequest();
    const name = parseConfiguratorName(body.name);
    const options = parsePvOptions(body.options);
    if ("error" in name || "errors" in options) {
      return refuse({
        ...("error" in name ? { name: name.error } : {}),
        ...("errors" in options ? options.errors : {}),
      });
    }
    const saved = await saveConfigurator(params.id, body.version, {
      name: name.value,
      options: options.value,
    });
    if (!saved) {
      return json(
        {
          success: false,
          error:
            "Jemand hat diesen PV-Konfigurator gerade gespeichert. Laden Sie die Seite neu, damit nichts verloren geht.",
        },
        409
      );
    }
    const old = readPvOptions(before.options);
    const changes = [
      { key: "Name", before: before.name, after: saved.name },
      ...(Object.keys(PARTS) as (keyof typeof PARTS)[]).map((part) => ({
        key: PARTS[part],
        before: old[part],
        after: options.value[part],
      })),
    ].filter(
      (change) => JSON.stringify(change.before) !== JSON.stringify(change.after)
    );
    if (changes.length) {
      await recordConfigurator(ctx, saved, "update", changes);
    }
    return json({ success: true, data: await configuratorAnswer(saved) });
  } catch (error) {
    return failed(error);
  }
}

/** Not while a questionnaire shows it. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await openConfigurator(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const { usedIn } = await configuratorAnswer(gate.configurator);
    if (usedIn.length) {
      return badRequest(
        `Er wird noch gebraucht, und zwar in: ${usedIn.join(", ")}.`
      );
    }
    await deleteConfigurator(params.id);
    await recordConfigurator(gate.ctx, gate.configurator, "delete", [
      { key: "Name", before: gate.configurator.name, after: null },
    ]);
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
export const DELETE = companyRoute(handleDelete);
