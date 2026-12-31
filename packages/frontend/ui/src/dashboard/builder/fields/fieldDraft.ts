/** Own fields while they are typed in or changed. Pure. */
import {
  type CustomField,
  type FieldTarget,
  type FieldType,
  type FieldValue,
  isFilterType,
  isSearchType,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";

const newId = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 12)}`;

export const newField = (
  target: FieldTarget,
  type: FieldType
): CustomField => ({
  id: newId("feld"),
  target,
  type,
  label: "",
  help: "",
  required: false,
  group: "",
  unit: "",
  options: [],
  seenBy: ["office"],
  changedBy: ["office"],
  onCard: false,
  inFilter: false,
  inSearch: target === "project" && isSearchType(type),
  isRetired: false,
});

/** The options as lines of a text. */
export const optionLines = (field: CustomField): string =>
  field.options
    .filter(({ isRetired }) => !isRetired)
    .map(({ label }) => label)
    .join("\n");

/**
 * The options after somebody changed the lines. Values point at the ids: a
 * line that is still there keeps its own, a line that was reworded in its
 * place too, and what was taken away still names values from before.
 */
export function withOptionLines(
  field: CustomField,
  text: string
): CustomField["options"] {
  const lines = text.split("\n").slice(0, 100);
  const before = field.options.filter(({ isRetired }) => !isRetired);
  const retired = field.options.filter(({ isRetired }) => isRetired);
  const isSameLength = lines.length === before.length;
  const used = new Set<string>();
  const next = lines.map((label, index) => {
    const known =
      [...before, ...retired].find(
        (option) => option.label === label && !used.has(option.id)
      ) ??
      (isSameLength && !lines.includes(before[index].label)
        ? before[index]
        : undefined);
    const id = known && !used.has(known.id) ? known.id : newId("wahl");
    used.add(id);
    return { id, label, isRetired: false };
  });
  return [
    ...next,
    ...[...before, ...retired]
      .filter(({ id, label }) => !used.has(id) && label.trim())
      .map((option) => ({ ...option, isRetired: true })),
  ];
}

/** Ticks that mean something for this field. */
export const listTicks = (field: CustomField) =>
  field.target === "project"
    ? ([
        field.type !== "file" && ["onCard", "Auf der Karte in der Übersicht"],
        isFilterType(field.type) && ["inFilter", "Als Filter in der Übersicht"],
        isSearchType(field.type) && ["inSearch", "Bei der Suche mitsuchen"],
      ].filter(Boolean) as ["onCard" | "inFilter" | "inSearch", string][])
    : [];

/** What is typed for a field; numbers as text until they are saved. */
export type FieldInputs = Record<string, unknown>;

export function inputsOf(
  fields: readonly CustomField[],
  values: Readonly<Record<string, unknown>>
): FieldInputs {
  return Object.fromEntries(
    fields.map((field) => {
      const value = values[field.id];
      return [
        field.id,
        field.type === "number" && typeof value === "number"
          ? String(value).replace(".", ",")
          : (value ?? null),
      ];
    })
  );
}

/** Only what is different from before. */
export function changedInputs(
  before: FieldInputs,
  after: FieldInputs
): Record<string, FieldValue | null> {
  return Object.fromEntries(
    Object.entries(after).filter(
      ([id, value]) => JSON.stringify(value) !== JSON.stringify(before[id])
    )
  ) as Record<string, FieldValue | null>;
}
