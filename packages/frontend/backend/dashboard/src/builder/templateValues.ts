/** What the conditions of a Vorlage can ask about a project. Server only. */
import { isFeatureOn } from "../platform/featureStore";
import {
  type TemplateDefinition,
  valueSourcesOf,
} from "../templates/templateDefinition";
import { answersByKey } from "./answerValues";
import { loadValues } from "./customValueStore";
import type { ProjectValues } from "./valueConditions";

/** Reads only what the Vorlage asks for. */
export async function valuesForTemplate(
  submit: { _id: unknown; data?: unknown; manual?: unknown },
  template: Pick<TemplateDefinition, "steps">
): Promise<ProjectValues> {
  const asked = valueSourcesOf(template);
  return {
    ...(asked.has("answer") ? { answer: answersByKey(submit) } : {}),
    ...(asked.has("field") && (await isFeatureOn("ownFields"))
      ? { field: await loadValues("project", String(submit._id)) }
      : {}),
  };
}
