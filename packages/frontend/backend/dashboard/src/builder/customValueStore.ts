/** The values of „Eigene Felder“ in the database. Server only. */
import CustomValues, {
  type CustomValuesInterface,
} from "../db/models/customValues";
import type { FieldTarget, FieldValue } from "./customFields";

export interface ValuePlace {
  target: FieldTarget;
  targetId: string;
  /** Null for a contact. */
  submitId: string | null;
}

export type StoredValues = Record<string, unknown>;

/** Values as stored, by the id of the field; read them with `readValue`. */
export async function loadValues(
  target: FieldTarget,
  targetId: string
): Promise<StoredValues> {
  const doc = await CustomValues.findOne(
    { target, targetId },
    "values"
  ).lean<CustomValuesInterface>();
  return doc?.values ?? {};
}

/** The values of many of the same kind, by their id. */
export async function loadValuesOf(
  target: FieldTarget,
  targetIds: readonly unknown[]
): Promise<Map<string, StoredValues>> {
  if (!targetIds.length) return new Map();
  const docs = await CustomValues.find(
    { target, targetId: { $in: targetIds.map(String) } },
    "targetId values"
  ).lean<CustomValuesInterface[]>();
  return new Map(docs.map((doc) => [doc.targetId, doc.values ?? {}]));
}

/** Everything in a project: its own, those of its steps and tasks. */
export async function loadProjectValues(
  submitId: string
): Promise<(ValuePlace & { values: StoredValues })[]> {
  const docs = await CustomValues.find({ submitId }).lean<
    CustomValuesInterface[]
  >();
  return docs.map(({ target, targetId, values }) => ({
    target,
    targetId,
    submitId,
    values: values ?? {},
  }));
}

/**
 * Writes these (checked) values and leaves the others as they are, so two
 * people can fill in two fields at the same time. Null takes one away.
 */
export async function saveValues(
  { target, targetId, submitId }: ValuePlace,
  values: Readonly<Record<string, FieldValue | null>>
): Promise<void> {
  const entries = Object.entries(values);
  if (!entries.length) return;
  const set = entries.filter(([, value]) => value !== null);
  const unset = entries.filter(([, value]) => value === null);
  await CustomValues.updateOne(
    { target, targetId },
    {
      $set: {
        submitId,
        updatedAt: new Date(),
        ...Object.fromEntries(
          set.map(([id, value]) => [`values.${id}`, value])
        ),
      },
      ...(unset.length
        ? {
            $unset: Object.fromEntries(
              unset.map(([id]) => [`values.${id}`, ""])
            ),
          }
        : {}),
    },
    { upsert: true }
  );
}

/** What was deleted needs its values no more. */
export async function deleteValues(
  target: FieldTarget,
  targetIds: readonly string[]
): Promise<void> {
  if (!targetIds.length) return;
  await CustomValues.deleteMany({ target, targetId: { $in: targetIds } });
}

/** A field was removed for good. */
export async function deleteFieldValues(
  fieldIds: readonly string[]
): Promise<void> {
  for (const id of fieldIds) {
    await CustomValues.updateMany(
      { [`values.${id}`]: { $exists: true } },
      { $unset: { [`values.${id}`]: "" } }
    );
  }
}

/** How many entries have a value in this field. */
export const countFieldValues = (fieldId: string): Promise<number> =>
  CustomValues.countDocuments({ [`values.${fieldId}`]: { $exists: true } });
