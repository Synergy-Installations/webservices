/** Reads and saves the Vorlagen. Server only. */
import { randomUUID } from "node:crypto";
import StepTemplate from "../db/models/stepTemplate";
import StepTemplateSettings, {
  STEP_TEMPLATE_SETTINGS_ID,
} from "../db/models/stepTemplateSettings";
import { loadSetup } from "../builder/setupStore";
import { isFeatureOn } from "../platform/featureStore";
import { ownDocumentId } from "../platform/perCompany";
import {
  StepText,
  StepTextEntry,
  stepTextsFrom,
  textOfTemplateStep,
} from "./stepTexts";
import {
  CODE_TEMPLATES,
  parseTemplate,
  StoredTemplate,
  TemplateContent,
  templateChanges,
  templatesFrom,
  TemplateView,
} from "./templateList";
import { isObject, readText } from "../platform/inputs";
import { SHIPPED_TEMPLATES } from "../services/shippedTemplates";
import type { TemplateDefinition } from "./templateDefinition";

const FIELDS = "key name description steps version";

/** Every Vorlage as stored, for the page where they are changed. */
export async function readTemplates(): Promise<TemplateView[]> {
  const [stored, settings, ofServices] = await Promise.all([
    StepTemplate.find({}, `${FIELDS} -_id`)
      .sort({ createdAt: 1 })
      .lean<StoredTemplate[]>(),
    StepTemplateSettings.findById(
      ownDocumentId(STEP_TEMPLATE_SETTINGS_ID)
    ).lean<{
      standardKey?: string | null;
    }>(),
    templatesOfServices(),
  ]);
  return templatesFrom(stored, settings?.standardKey, ofServices);
}

/** The shipped Vorlagen of the services this company has. */
async function templatesOfServices(): Promise<TemplateDefinition[]> {
  if (!(await isFeatureOn("services"))) return [];
  const { services } = await loadSetup("services");
  const used = new Set(
    services.flatMap(({ templates }) => templates.map(({ key }) => key))
  );
  return Object.values(SHIPPED_TEMPLATES).filter(({ key }) => used.has(key));
}

/**
 * The Vorlagen that count right now, the standard one first. Everything that
 * needs a Vorlage asks here. While „Vorlagen für Schritte ändern“ is
 * switched off, those of the code.
 */
export async function loadTemplates(): Promise<TemplateView[]> {
  return (await isFeatureOn("stepTemplateEditor"))
    ? readTemplates()
    : templatesFrom([], null, await templatesOfServices());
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
  const entries = [
    ...templates,
    ...CODE_TEMPLATES,
    // Its steps may still be in projects when a service is gone.
    ...((await isFeatureOn("services"))
      ? Object.values(SHIPPED_TEMPLATES)
      : []),
  ]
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
    { key, version },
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
    key,
  });
  return deletedCount > 0;
}

export async function setStandardTemplate(key: string): Promise<void> {
  await StepTemplateSettings.updateOne(
    { _id: ownDocumentId(STEP_TEMPLATE_SETTINGS_ID) },
    { $set: { standardKey: key } },
    { upsert: true }
  );
}

/** What is stored of the Vorlagen, for „Verlauf“ and the package. */
export interface TemplateSetup {
  standardKey: string | null;
  templates: (TemplateContent & { key: string })[];
}

export async function readTemplateSetup(): Promise<TemplateSetup> {
  const all = await readTemplates();
  return {
    standardKey: all.find((template) => template.isStandard)?.key ?? null,
    templates: all
      .filter(({ origin }) => origin !== "code")
      .map(({ key, name, description, steps }) => ({
        key,
        name,
        description,
        steps,
      })),
  };
}

/**
 * Writes them all; Vorlagen that are not in there are gone afterwards.
 * `isTry`: only says what would change.
 */
export async function saveTemplateSetup(
  value: unknown,
  isTry = false
): Promise<{ key: string; before: unknown; after: unknown }[]> {
  const input = isObject(value) ? value : {};
  const before = await readTemplateSetup();
  const next = (Array.isArray(input.templates) ? input.templates : []).flatMap(
    (template) => {
      const key = isObject(template) ? readText(template.key) : "";
      const parsed = parseTemplate(template);
      return /^[a-z0-9-]{1,80}$/.test(key) && !("error" in parsed)
        ? [{ key, ...parsed.value }]
        : [];
    }
  );
  const changes: { key: string; before: unknown; after: unknown }[] = [];
  const note = (
    old: TemplateContent | null,
    template: TemplateContent | null
  ) => {
    const name = (template ?? old)?.name;
    for (const change of templateChanges(old, template)) {
      changes.push({ ...change, key: `${name}: ${change.key}` });
    }
  };
  for (const { key, ...content } of next) {
    const old = before.templates.find((template) => template.key === key);
    if (old && JSON.stringify(old) === JSON.stringify({ key, ...content })) {
      continue;
    }
    note(old ?? null, content);
    if (isTry) continue;
    await StepTemplate.updateOne(
      { key },
      { $set: content, $inc: { version: 1 } },
      { upsert: true, runValidators: true }
    );
  }
  for (const old of before.templates) {
    if (next.some(({ key }) => key === old.key)) continue;
    const original = [
      ...CODE_TEMPLATES,
      ...Object.values(SHIPPED_TEMPLATES),
    ].find(({ key }) => key === old.key);
    note(old, original ?? null);
    if (!isTry) await removeTemplate(old.key);
  }
  const all = await readTemplates();
  const standard = all.find(({ key }) => key === input.standardKey);
  if (standard && standard.key !== before.standardKey) {
    if (!isTry) await setStandardTemplate(standard.key);
    changes.push({
      key: "Standard für neue Anfragen",
      before: before.standardKey,
      after: standard.key,
    });
  }
  return changes;
}
