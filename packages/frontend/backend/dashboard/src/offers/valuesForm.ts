/**
 * The Kalkulationswerte as somebody types them: one text per field, by the
 * same place that a wrong field is reported with („tiers.0.cents“). For the
 * form and for the file to fill in. Pure.
 */
import { OFFER_GROUPS, ROOF_TYPES } from "../material/groups";
import { readTable } from "../material/priceSource";
import { isObject } from "../platform/inputs";
import { centsToInput } from "../platform/money";
import {
  CUSTOMER_TYPES,
  PARTNER_SCOPES,
  RUNNING_COSTS,
  SURCHARGES,
  VALUE_SECTION_KEYS,
  VALUE_SECTIONS,
  ValueSection,
  ValueSections,
} from "./calculationValues";

export type TypedValues = Record<string, string>;

export interface ValueField {
  path: string;
  label: string;
  unit: string;
}

/** Parts that are lists of rows, with the fields of a row. */
export const VALUE_ROWS = {
  tiers: ["belowKwp", "cents"],
  steps: ["belowMetres", "factor"],
  extras: ["label", "cents", "per"],
} as const;
export type ValueRows = keyof typeof VALUE_ROWS;

const PER_KWP = "€ je kWp";

const labelled = (
  prefix: string,
  options: Record<string, string | { label: string }>,
  unit: string,
  suffix = ""
): ValueField[] =>
  Object.entries(options).map(([key, option]) => ({
    path: `${prefix}.${key}`,
    label: (typeof option === "string" ? option : option.label) + suffix,
    unit,
  }));

const rows = <T>(count: number, fields: (index: number) => T[]): T[] =>
  Array.from({ length: count }, (_, index) => fields(index)).flat();

/** Every field of a part, with `count` rows in its list. */
export function valueFields(section: ValueSection, count = 0): ValueField[] {
  switch (section) {
    case "labour":
      return [
        {
          path: "basis",
          label: "Gerechnet wird nach",
          unit: "Größe oder Dachart",
        },
        ...rows(count, (index) => [
          {
            path: `tiers.${index}.belowKwp`,
            label: `Stufe ${index + 1}: Anlagen unter`,
            unit: "kWp",
          },
          {
            path: `tiers.${index}.cents`,
            label: `Stufe ${index + 1}: Preis`,
            unit: PER_KWP,
          },
        ]),
        ...labelled("roofs", ROOF_TYPES, PER_KWP),
      ];
    case "surcharges":
      return [
        ...rows(count, (index) => [
          {
            path: `steps.${index}.belowMetres`,
            label: `Länge ${index + 1}: kürzer als`,
            unit: "m",
          },
          {
            path: `steps.${index}.factor`,
            label: `Länge ${index + 1}: Faktor`,
            unit: "mal",
          },
        ]),
        ...labelled("small", SURCHARGES, PER_KWP),
        { path: "boundaryKwp", label: "Große Anlagen ab", unit: "kWp" },
        ...labelled("large", SURCHARGES, PER_KWP, " (große Anlagen)"),
      ];
    case "running":
      return Object.entries(RUNNING_COSTS).map(([key, { label, unit }]) => ({
        path: `running.${key}`,
        label,
        unit,
      }));
    case "margins":
      return Object.entries(CUSTOMER_TYPES).flatMap(([type, name]) =>
        labelled(type, OFFER_GROUPS, "%").map((field) => ({
          ...field,
          label: `${name}: ${field.label}`,
        }))
      );
    case "check":
      return [
        {
          path: "hourCents",
          label: "Stundensatz",
          unit: "€ je Person und Stunde",
        },
        { path: "reservePercent", label: "Mindestaufschlag", unit: "%" },
      ];
    case "partner":
      return [
        ...labelled("scopes", PARTNER_SCOPES, PER_KWP),
        ...rows(count, (index) => [
          {
            path: `extras.${index}.label`,
            label: `Zusatz ${index + 1}: Bezeichnung`,
            unit: "Text",
          },
          {
            path: `extras.${index}.cents`,
            label: `Zusatz ${index + 1}: Betrag`,
            unit: "€",
          },
          {
            path: `extras.${index}.per`,
            label: `Zusatz ${index + 1}: gerechnet`,
            unit: "je kWp oder pauschal",
          },
        ]),
      ];
  }
}

const isAmount = (path: string) =>
  /(^|\.)(cents|hourCents)$|^(roofs|small|large|running|scopes)\./.test(path);

/** Stored values as text for the form. */
export function typedValues<S extends ValueSection>(
  section: S,
  value: ValueSections[S]
): TypedValues {
  const typed: TypedValues = {};
  const walk = (path: string, entry: unknown) => {
    if (typeof entry === "number") {
      typed[path] = isAmount(path)
        ? centsToInput(entry)
        : String(entry).replace(".", ",");
    } else if (typeof entry === "string") typed[path] = entry;
    else if (Array.isArray(entry)) {
      entry.forEach((row, index) => walk(`${path}.${index}`, row));
    } else if (isObject(entry)) {
      for (const [key, child] of Object.entries(entry)) {
        walk(path ? `${path}.${key}` : key, child);
      }
    }
  };
  walk(section === "running" ? "running" : "", value);
  return typed;
}

/** How many rows of a list are on the form. */
export const rowCount = (typed: TypedValues, list: ValueRows): number =>
  Math.max(
    0,
    ...Object.keys(typed).map((path) => {
      const [name, index] = path.split(".");
      return name === list ? Number(index) + 1 : 0;
    })
  );

/** Without the rows in which nothing stands; the others move up. */
export function withoutEmptyRows(typed: TypedValues): TypedValues {
  const result: TypedValues = {};
  const lists = Object.keys(VALUE_ROWS) as ValueRows[];
  for (const [path, text] of Object.entries(typed)) {
    if (!lists.includes(path.split(".")[0] as ValueRows)) result[path] = text;
  }
  for (const list of lists) {
    let next = 0;
    for (let index = 0; index < rowCount(typed, list); index++) {
      const fields = VALUE_ROWS[list].map(
        (field) => [field, typed[`${list}.${index}.${field}`] ?? ""] as const
      );
      // „je kWp“ alone is only what the choice starts with.
      if (!fields.some(([field, text]) => field !== "per" && text.trim())) {
        continue;
      }
      for (const [field, text] of fields) {
        result[`${list}.${next}.${field}`] = text;
      }
      next += 1;
    }
  }
  return result;
}

/** The form as `parseValueSection` reads it. */
export function valueOf(
  section: ValueSection,
  typed: TypedValues
): Record<string, unknown> {
  const value: Record<string, any> = {};
  for (const [path, text] of Object.entries(typed)) {
    const parts = path.split(".");
    let target: any = value;
    parts.forEach((part, index) => {
      if (index === parts.length - 1) target[part] = text;
      else {
        target[part] ??= /^\d+$/.test(parts[index + 1]) ? [] : {};
        target = target[part];
      }
    });
  }
  return section === "running" ? (value.running ?? {}) : value;
}

/* ------------------------------------------------------------------ */
/* The file to fill in                                                  */
/* ------------------------------------------------------------------ */

const FILE_COLUMNS = ["Bereich", "Bezeichnung", "Einheit", "Wert"];
const PLACEHOLDER = "bitte eintragen";
/** Rows for lists; more can be added on the page. */
const FILE_ROWS = 10;

export const VALUES_FILE_NAME = "Kalkulationswerte-Vorlage.csv";

const csvCell = (text: string) =>
  /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;

/** Every field with a placeholder: there are no prices in the code. */
export const exampleValuesFile = (): string =>
  // The first character tells Excel that „ä“ is an „ä“.
  "\uFEFF" +
  [
    FILE_COLUMNS,
    ...VALUE_SECTION_KEYS.flatMap((section) =>
      valueFields(section, FILE_ROWS).map(({ label, unit }) => [
        VALUE_SECTIONS[section].name,
        label,
        unit,
        PLACEHOLDER,
      ])
    ),
  ]
    .map((cells) => cells.map(csvCell).join(";"))
    .join("\r\n");

export interface ValuesFile {
  /** Only the parts in which something is filled in. */
  sections: Partial<Record<ValueSection, TypedValues>>;
  /** Rows we do not know. */
  unknown: string[];
}

/** Reads the filled-in file. Nothing is stored: it only fills the form. */
export function readValuesFile(
  content: string
): { value: ValuesFile } | { error: string } {
  const read = readTable(content);
  if ("error" in read) return read;
  const { columns, rows: body } = read.table;
  const [part, label, , text] = FILE_COLUMNS.map((name) =>
    columns.indexOf(name)
  );
  if (part < 0 || label < 0 || text < 0) {
    return {
      error:
        "Das ist nicht die Vorlage. Bitte die Vorlage herunterladen und nur die Spalte „Wert“ ausfüllen.",
    };
  }
  const sections: ValuesFile["sections"] = {};
  const unknown: string[] = [];
  for (const { cells } of body) {
    const value = (cells[text] ?? "").trim();
    if (!value || value.toLowerCase() === PLACEHOLDER) continue;
    const section = VALUE_SECTION_KEYS.find(
      (key) => VALUE_SECTIONS[key].name === cells[part]
    );
    const field =
      section &&
      valueFields(section, FILE_ROWS * 2).find(
        (entry) => entry.label === cells[label]
      );
    if (!section || !field) {
      unknown.push([cells[part], cells[label]].filter(Boolean).join(": "));
      continue;
    }
    const typed = (sections[section] ??= {});
    if (field.path === "basis") {
      typed.basis = /dach/i.test(value) ? "roof" : "size";
    } else if (field.path.endsWith(".per")) {
      typed[field.path] = /pausch/i.test(value) ? "flat" : "kwp";
    } else typed[field.path] = value;
  }
  if (!Object.keys(sections).length) {
    return {
      error: unknown.length
        ? "Die Zeilen in der Datei sind nicht bekannt. Bitte die Vorlage verwenden."
        : "In der Spalte „Wert“ steht noch nichts.",
    };
  }
  return { value: { sections, unknown } };
}
