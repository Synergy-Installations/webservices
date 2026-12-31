import type { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import {
  type QuestionnaireDefinition,
  readDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  companyInForms,
  formOrigins,
} from "@com.synergy/frontend-backend-dashboard/forms/formAddress";
import {
  findForm,
  type SaveResult,
  toView,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import type {
  FormDetails,
  FormsContext,
} from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { configuratorNames } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/configuratorStore";
import { loadTemplates } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import { recordChanges } from "./_audit";
import { json, requireAdmin } from "./_auth";
import { requireFeature } from "./_features";
import { loadPeople } from "./_people";
import { notFound } from "./_submitWrite";

type StoredForm = NonNullable<Awaited<ReturnType<typeof findForm>>>;

/** Admins only, and only while the function is switched on. */
export async function openForms(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("questionnaires");
  if (off) return { error: off };
  await dbConnect();
  return gate;
}

export async function openForm(
  req: NextRequest,
  id: string
): Promise<{ ctx: AccessContext; form: StoredForm } | { error: Response }> {
  const gate = await openForms(req);
  if ("error" in gate) return gate;
  const form = await findForm(id);
  return form ? { ...gate, form } : { error: notFound() };
}

/** What the company has: for the check before publishing and the choices. */
export async function formsContext(req: NextRequest): Promise<FormsContext> {
  const [
    settings,
    company,
    origins,
    hasMontage,
    hasPv,
    hasEmbed,
    configurators,
  ] = await Promise.all([
    loadSetup("forms"),
    companyInForms(),
    formOrigins(req.nextUrl.origin),
    isFeatureOn("customerSelfBooking"),
    isFeatureOn("ownPvConfigurators"),
    isFeatureOn("questionnaireEmbed"),
    configuratorNames(),
  ]);
  return {
    ...settings,
    company,
    origins,
    hasMontage,
    hasPv,
    configurators: hasPv ? configurators : {},
    hasEmbed,
  };
}

/** Names to choose from in the settings of a questionnaire. */
export async function formChoices() {
  const [templates, people] = await Promise.all([
    loadTemplates(),
    loadPeople(),
  ]);
  return {
    templates: templates.map(({ key, name }) => ({ key, name })),
    people: people.map((person) => ({
      id: person._id,
      name: personLabel(person) || person.emailAddress,
    })),
  };
}

export const toDetails = (form: StoredForm): FormDetails => ({
  ...toView(form),
  draft: readDefinition(form.draft),
  draftVersion: form.draftVersion,
});

export const recordForm = (
  ctx: AccessContext,
  form: { _id: unknown; name: string },
  action: "create" | "update" | "delete",
  changes: readonly { key: string; before: unknown; after: unknown }[]
): Promise<void> =>
  recordChanges(
    ctx,
    { entityType: "questionnaire", entityId: String(form._id) },
    action,
    "value",
    changes,
    form.name
  );

/** The answer to a save that did not work. */
export function refuseSave(result: Extract<SaveResult, { error: string }>) {
  switch (result.error) {
    case "missing":
      return notFound();
    case "slugTaken":
      return json(
        {
          success: false,
          error: "Diese Adresse hat schon ein anderer Fragebogen.",
          fields: { slug: "Diese Adresse hat schon ein anderer Fragebogen." },
        },
        409
      );
    case "changed":
      return json(
        {
          success: false,
          error:
            "Jemand hat diesen Fragebogen gerade gespeichert. Laden Sie die Seite neu, damit nichts verloren geht.",
          code: "CHANGED",
        },
        409
      );
  }
}

/** Only what the choices offer: a user of somebody else never gets in. */
export async function withKnownPeople(
  definition: QuestionnaireDefinition
): Promise<QuestionnaireDefinition> {
  if (!definition.participants.length) return definition;
  const known = new Set((await loadPeople()).map(({ _id }) => _id));
  return {
    ...definition,
    participants: definition.participants.filter((id) => known.has(id)),
  };
}
