import type { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import type { PvConfiguratorInterface } from "@com.synergy/frontend-backend-dashboard/models/pvConfigurator";
import { MAX_NAME } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { formsWithConfigurator } from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import { readText } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  findConfigurator,
  toConfiguratorView,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/configuratorStore";
import { recordChanges } from "./_audit";
import { requireFeature } from "./_features";
import { openForms } from "./_questionnaires";
import { notFound } from "./_submitWrite";

/** Admins only, while questionnaires and this function are switched on. */
export async function openConfigurators(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await openForms(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("ownPvConfigurators");
  return off ? { error: off } : gate;
}

export interface OpenedConfigurator {
  ctx: AccessContext;
  configurator: PvConfiguratorInterface;
}

export async function openConfigurator(
  req: NextRequest,
  id: string
): Promise<OpenedConfigurator | { error: Response }> {
  const gate = await openConfigurators(req);
  if ("error" in gate) return gate;
  const configurator = await findConfigurator(id);
  return configurator ? { ...gate, configurator } : { error: notFound() };
}

/** With the questionnaires it stands in. */
export const configuratorAnswer = async (doc: PvConfiguratorInterface) => ({
  ...toConfiguratorView(doc),
  usedIn: await formsWithConfigurator(String(doc._id)),
});

export function parseConfiguratorName(
  input: unknown
): { value: string } | { error: string } {
  const name = readText(input);
  if (!name) return { error: "Bitte einen Namen eintragen." };
  return name.length > MAX_NAME
    ? { error: `Höchstens ${MAX_NAME} Zeichen.` }
    : { value: name };
}

export const recordConfigurator = (
  ctx: AccessContext,
  configurator: { _id: unknown; name: string },
  action: "create" | "update" | "delete",
  changes: readonly { key: string; before: unknown; after: unknown }[]
): Promise<void> =>
  recordChanges(
    ctx,
    { entityType: "pvConfigurator", entityId: String(configurator._id) },
    action,
    "value",
    changes,
    configurator.name
  );
