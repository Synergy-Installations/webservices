/**
 * Own questionnaires in the database, always those of the company of the
 * frame. Server only.
 */
import { Types } from "mongoose";
import QuestionnaireModel, {
  type QuestionnaireInterface,
} from "../db/models/questionnaire";
import QuestionnaireDay from "../db/models/questionnaireDay";
import QuestionnaireVersion, {
  type QuestionnaireVersionInterface,
} from "../db/models/questionnaireVersion";
import { isDocumentId, todayInVienna } from "../platform/inputs";
import {
  type QuestionnaireDefinition,
  questionsOf,
  readDefinition,
} from "./definition";
import type { FormQuestions, FormView } from "./formView";
import { freeSlug } from "./formView";
import type { CountReport } from "./statistics";

/** As the dashboard gets it. */
export const toView = (doc: QuestionnaireInterface): FormView => ({
  id: String(doc._id),
  name: doc.name,
  slug: doc.slug,
  isRetired: !!doc.isRetired,
  publishedVersion: doc.publishedVersion ?? null,
  publishedAt: doc.publishedAt ? new Date(doc.publishedAt).toISOString() : null,
  hasChanges: doc.publishedDraft !== doc.draftVersion,
  updatedAt: new Date(doc.updatedAt).toISOString(),
  websites: doc.websites ?? [],
});

const isTaken = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

/** Those that count for the subscription: all but the retired ones. */
export const countForms = (): Promise<number> =>
  QuestionnaireModel.countDocuments({ isRetired: { $ne: true } });

export async function listForms(): Promise<FormView[]> {
  const docs = await QuestionnaireModel.find({})
    .sort({ updatedAt: -1 })
    .lean<QuestionnaireInterface[]>();
  return docs.map(toView);
}

/** What visitors are asked today; as long as it is not online, the draft. */
export async function listFormQuestions(): Promise<FormQuestions[]> {
  const docs = await QuestionnaireModel.find({ isRetired: { $ne: true } })
    .sort({ name: 1 })
    .lean<QuestionnaireInterface[]>();
  return Promise.all(
    docs.map(async (doc) => {
      const id = String(doc._id);
      const online =
        doc.publishedVersion && (await loadVersion(id, doc.publishedVersion));
      return {
        id,
        name: doc.name,
        questions: questionsOf(online || readDefinition(doc.draft)),
      };
    })
  );
}

/**
 * Names of the questionnaires that show this PV-Konfigurator, in the draft
 * or online: it must not disappear under them.
 */
export async function formsWithConfigurator(id: string): Promise<string[]> {
  const isIn = (definition: QuestionnaireDefinition | null) =>
    !!definition &&
    questionsOf(definition).some(
      ({ kind, configurator }) => kind === "pv" && configurator === id
    );
  const docs = await QuestionnaireModel.find()
    .sort({ name: 1 })
    .lean<QuestionnaireInterface[]>();
  const uses = await Promise.all(
    docs.map(
      async (doc) =>
        isIn(readDefinition(doc.draft)) ||
        (!!doc.publishedVersion &&
          isIn(await loadVersion(String(doc._id), doc.publishedVersion)))
    )
  );
  return docs.filter((_, index) => uses[index]).map(({ name }) => name);
}

export const findForm = async (
  id: string
): Promise<QuestionnaireInterface | null> =>
  isDocumentId(id)
    ? QuestionnaireModel.findById(id).lean<QuestionnaireInterface>()
    : null;

export async function createForm(input: {
  name: string;
  definition: QuestionnaireDefinition;
  websites: string[];
}): Promise<QuestionnaireInterface> {
  const now = new Date();
  for (;;) {
    const taken = await QuestionnaireModel.find({}, "slug").lean<
      { slug: string }[]
    >();
    try {
      const doc = await QuestionnaireModel.create({
        name: input.name,
        slug: freeSlug(input.name, new Set(taken.map(({ slug }) => slug))),
        draft: input.definition,
        draftVersion: 1,
        websites: input.websites,
        createdAt: now,
        updatedAt: now,
      });
      return doc.toObject() as QuestionnaireInterface;
    } catch (error) {
      // Somebody took the same name at the same moment.
      if (!isTaken(error)) throw error;
    }
  }
}

export type SaveResult =
  | { form: QuestionnaireInterface }
  | { error: "missing" | "changed" | "slugTaken" };

/** Only if nobody saved in between (`version` is the one that was read). */
export async function saveForm(
  id: string,
  version: number,
  changes: Partial<
    Pick<QuestionnaireInterface, "name" | "slug" | "websites">
  > & { draft?: QuestionnaireDefinition }
): Promise<SaveResult> {
  try {
    const form = await QuestionnaireModel.findOneAndUpdate(
      { _id: id, draftVersion: version },
      {
        $set: { ...changes, updatedAt: new Date() },
        // Name, address and websites are not part of a version.
        ...(changes.draft ? { $inc: { draftVersion: 1 } } : {}),
      },
      { new: true }
    ).lean<QuestionnaireInterface>();
    if (form) return { form };
    return { error: (await findForm(id)) ? "changed" : "missing" };
  } catch (error) {
    if (isTaken(error)) return { error: "slugTaken" };
    throw error;
  }
}

/** Puts the draft online as a new version. */
export async function publishForm(
  id: string,
  draftVersion: number,
  by: string
): Promise<SaveResult> {
  const form = await findForm(id);
  if (!form) return { error: "missing" };
  if (form.draftVersion !== draftVersion) return { error: "changed" };
  const last = await QuestionnaireVersion.findOne(
    { questionnaireId: form._id },
    "version"
  )
    .sort({ version: -1 })
    .lean<{ version: number }>();
  const version = (last?.version ?? 0) + 1;
  const now = new Date();
  try {
    await QuestionnaireVersion.create({
      questionnaireId: form._id,
      version,
      definition: readDefinition(form.draft),
      publishedAt: now,
      publishedBy: by,
    });
  } catch (error) {
    if (isTaken(error)) return { error: "changed" };
    throw error;
  }
  const published = await QuestionnaireModel.findOneAndUpdate(
    { _id: form._id },
    {
      $set: {
        publishedVersion: version,
        publishedDraft: draftVersion,
        publishedAt: now,
        updatedAt: now,
        isRetired: false,
      },
    },
    { new: true }
  ).lean<QuestionnaireInterface>();
  return published ? { form: published } : { error: "missing" };
}

export const retireForm = (
  id: string,
  isRetired: boolean
): Promise<QuestionnaireInterface | null> =>
  QuestionnaireModel.findOneAndUpdate(
    { _id: id },
    { $set: { isRetired, updatedAt: new Date() } },
    { new: true }
  ).lean<QuestionnaireInterface>();

/** Only one that never was online: otherwise Anfragen name it. */
export async function deleteForm(id: string): Promise<boolean> {
  const { deletedCount } = await QuestionnaireModel.deleteOne({
    _id: id,
    publishedVersion: null,
  });
  return !!deletedCount;
}

// --- For visitors ----------------------------------------------------------

export interface OnlineForm {
  id: string;
  name: string;
  slug: string;
  version: number;
  definition: QuestionnaireDefinition;
  websites: string[];
}

export async function loadVersion(
  questionnaireId: string,
  version: number
): Promise<QuestionnaireDefinition | null> {
  if (!isDocumentId(questionnaireId) || !Number.isInteger(version)) return null;
  const doc = await QuestionnaireVersion.findOne({
    questionnaireId: new Types.ObjectId(questionnaireId),
    version,
  }).lean<QuestionnaireVersionInterface>();
  return doc && readDefinition(doc.definition);
}

/**
 * The questionnaire under this address, as long as it is online. `version`:
 * the one a visitor began with; another one than of today is fine.
 */
export async function findOnlineForm(
  slug: string,
  version?: number
): Promise<OnlineForm | null> {
  const doc = await QuestionnaireModel.findOne({
    slug,
    isRetired: { $ne: true },
    publishedVersion: { $ne: null },
  }).lean<QuestionnaireInterface>();
  if (!doc?.publishedVersion) return null;
  const wanted = version ?? doc.publishedVersion;
  const definition = await loadVersion(String(doc._id), wanted);
  return (
    definition && {
      id: String(doc._id),
      name: doc.name,
      slug: doc.slug,
      version: wanted,
      definition,
      websites: doc.websites ?? [],
    }
  );
}

// --- Numbers ---------------------------------------------------------------

const today = () => todayInVienna();

export async function countReport(
  questionnaireId: string,
  { what, page }: CountReport
): Promise<void> {
  await QuestionnaireDay.updateOne(
    { questionnaireId: new Types.ObjectId(questionnaireId), day: today() },
    { $inc: { [page ? `${what}.${page}` : what]: 1 } },
    { upsert: true }
  );
}

/**
 * Counts an Anfrage if there is room for one more today. "firstFull": the
 * first one that has none; the office gets a note then.
 */
export async function takePlace(
  questionnaireId: string,
  perDay: number
): Promise<"ok" | "firstFull" | "full"> {
  const day = {
    questionnaireId: new Types.ObjectId(questionnaireId),
    day: today(),
  };
  // Creates the day, so that the check below always finds one.
  await QuestionnaireDay.updateOne(
    day,
    { $setOnInsert: { opened: 0 } },
    { upsert: true }
  );
  const taken = await QuestionnaireDay.updateOne(
    { ...day, submitted: { $lt: perDay } },
    { $inc: { submitted: 1 } }
  );
  if (taken.modifiedCount) return "ok";
  const noted = await QuestionnaireDay.updateOne(
    { ...day, isFullNoted: { $ne: true } },
    { $set: { isFullNoted: true } }
  );
  return noted.modifiedCount ? "firstFull" : "full";
}

/** The Anfrage could not be saved after all. */
export async function givePlaceBack(questionnaireId: string): Promise<void> {
  await QuestionnaireDay.updateOne(
    { questionnaireId: new Types.ObjectId(questionnaireId), day: today() },
    { $inc: { submitted: -1 } }
  );
}

/** The counters since this day, for `sumNumbers`. */
export const loadDays = (
  questionnaireId: string,
  since: string
): Promise<unknown[]> =>
  QuestionnaireDay.find({
    questionnaireId: new Types.ObjectId(questionnaireId),
    day: { $gte: since },
  }).lean<unknown[]>();
