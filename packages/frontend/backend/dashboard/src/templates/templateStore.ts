/** Reads and saves the Vorlagen. Server only. */
import { randomUUID } from "node:crypto";
import StepTemplate from "../db/models/stepTemplate";
import StepTemplateSettings, {
  STEP_TEMPLATE_SETTINGS_ID,
} from "../db/models/stepTemplateSettings";
import { isFeatureOn } from "../platform/featureStore";
import { TENANT_ID } from "../platform/tenant";
import {
  StepText,
  StepTextEntry,
  stepTextsFrom,
  textOfTemplateStep,
} from "./stepTexts";
import {
  CODE_TEMPLATES,
  StoredTemplate,
  TemplateContent,
  templatesFrom,
  TemplateView,
} from "./templateList";

const FIELDS = "key name description steps version";

/** Every Vorlage as stored, for the page where they are changed. */
export async function readTemplates(): Promise<TemplateView[]> {
  const [stored, settings] = await Promise.all([
    StepTemplate.find({ tenantId: TENANT_ID }, `${FIELDS} -_id`)
      .sort({ createdAt: 1 })
      .lean<StoredTemplate[]>(),
    StepTemplateSettings.findById(STEP_TEMPLATE_SETTINGS_ID).lean<{
      standardKey?: string | null;
    }>(),
  ]);
  return templatesFrom(stored, settings?.standardKey);
}

/**
 * The Vorlagen that count right now, the standard one first. Everything that
 * needs a Vorlage asks here. While „Vorlagen für Schritte ändern“ is
 * switched off, those of the code.
 */
export async function loadTemplates(): Promise<TemplateView[]> {
  return (await isFeatureOn("stepTemplateEditor"))
    ? readTemplates()
    : templatesFrom([]);
}

/**
 * The texts of all steps. Those of the code stay known: an Anfrage may have
 * steps from before a Vorlage was changed.
 */
export async function loadStepTexts(): Promise<{
  entries: StepTextEntry[];
  textOf: (title: unknown) => StepText;
}> {
  const templates = await loadTemplates();
  const entries = [...templates, ...CODE_TEMPLATES]
    .flatMap((template) => template.steps)
    .map(textOfTemplateStep);
  return { entries, textOf: stepTextsFrom(entries) };
}

const isDuplicate = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

/**
 * Saves a Vorlage if nobody saved it since `version` was read; false if
 * somebody did.
 */
export async function saveTemplate(
  key: string,
  content: TemplateContent,
  version: number
): Promise<boolean> {
  if (version === 0) {
    try {
      await StepTemplate.create({ key, ...content, version: 1 });
      return true;
    } catch (error) {
      if (isDuplicate(error)) return false;
      throw error;
    }
  }
  const { matchedCount } = await StepTemplate.updateOne(
    { tenantId: TENANT_ID, key, version },
    { $set: { ...content }, $inc: { version: 1 } },
    { runValidators: true }
  );
  return matchedCount > 0;
}

/** A new Vorlage with the content of another one. Returns its key. */
export async function copyTemplate(content: TemplateContent): Promise<string> {
  const key = `eigene-${randomUUID().slice(0, 8)}`;
  await StepTemplate.create({ key, ...content, version: 1 });
  return key;
}

/**
 * Takes the stored entry away: a Vorlage of the code is as at the start
 * again, a copy is gone.
 */
export async function removeTemplate(key: string): Promise<boolean> {
  const { deletedCount } = await StepTemplate.deleteOne({
    tenantId: TENANT_ID,
    key,
  });
  return deletedCount > 0;
}

export async function setStandardTemplate(key: string): Promise<void> {
  await StepTemplateSettings.updateOne(
    { _id: STEP_TEMPLATE_SETTINGS_ID },
    { $set: { standardKey: key } },
    { upsert: true }
  );
}
