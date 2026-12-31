"use client";

import { Download, Plus, Upload } from "lucide-react";
import { useId, useState } from "react";
import {
  useGetCalculationValuesQuery,
  useSaveCalculationValuesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  CalculationValues,
  isSectionEmpty,
  needsProvenance,
  parseValueSection,
  VALUE_SECTION_KEYS,
  VALUE_SECTIONS,
  ValueSection,
} from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  exampleValuesFile,
  readValuesFile,
  rowCount,
  TypedValues,
  typedValues,
  valueFields,
  valueOf,
  VALUES_FILE_NAME,
  withoutEmptyRows,
} from "@com.synergy/frontend-backend-dashboard/offers/valuesForm";
import { decodeFile } from "@com.synergy/frontend-backend-dashboard/material/priceSource";
import { describeProvenance } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import { useCompanyName } from "../companies/useCompanyName";
import {
  ActionButton,
  newProvenance,
  ProblemText,
  ProvenanceFields,
  QueryState,
  SelectField,
  TextField,
  TypedProvenance,
} from "../offers/fields";
import { FIELDS_WRONG, Problem, problemOf } from "../offers/problem";
import { SaveRow } from "../settings/SaveRow";
import { Card } from "../shared/page/Card";
import { StatusBadge } from "../shared/page/StatusBadge";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Values out of a file, for one part of the page to put into its fields. */
interface Filled {
  sections: Partial<Record<ValueSection, TypedValues>>;
  fileName: string;
  /** Counts up, so that the same file can be read twice. */
  turn: number;
}

/**
 * „Kalkulationswerte“: prices for the work, surcharges and Aufschläge. Every
 * part saves itself. Delivered empty.
 */
export const ValuesPage = () => {
  const t = useT();
  const query = useGetCalculationValuesQuery();
  const companyName = useCompanyName();
  const values = query.data?.data;
  const [filled, setFilled] = useState<Filled | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const fileId = useId();

  if (!values) {
    return (
      <QueryState
        query={query}
        failed={t("Die Kalkulationswerte konnten nicht geladen werden.")}
      />
    );
  }

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([exampleValuesFile()], { type: "text/csv;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = VALUES_FILE_NAME;
    link.click();
    // Safari still reads it after the click.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    setProblem(null);
    const read = readValuesFile(decodeFile(await file.arrayBuffer()));
    if ("error" in read) {
      setProblem(read.error);
      return;
    }
    const { sections, unknown } = read.value;
    setFilled((before) => ({
      sections,
      fileName: file.name,
      turn: (before?.turn ?? 0) + 1,
    }));
    setMessage(
      t(
        `Eingetragen, aber noch nicht gespeichert: ${VALUE_SECTION_KEYS.filter(
          (key) => sections[key]
        )
          .map((key) => t(VALUE_SECTIONS[key].name))
          .join(
            ", "
          )}.${unknown.length ? ` Nicht bekannt: ${unknown.slice(0, 5).join(", ")}.` : ""}`
      )
    );
  };

  return (
    <>
      <p className="mb-3 max-w-prose text-sm text-gray-600">
        {t(
          `Alle Preise sind netto: was es ${companyName} kostet. Der Aufschlag kommt in der Kalkulation dazu. Was hier fehlt, sagt die Kalkulation.`
        )}
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ActionButton icon={Download} onClick={download}>
          {t("Leere Vorlage herunterladen")}
        </ActionButton>
        <input
          id={fileId}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="peer sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            openFile(file).catch(() =>
              setProblem("Die Datei ließ sich nicht öffnen.")
            );
            event.target.value = "";
          }}
        />
        <label
          htmlFor={fileId}
          className={buttonClasses(
            "secondary",
            "cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-700"
          )}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          {t("Ausgefüllte Vorlage einlesen")}
        </label>
      </div>
      <ProblemText className="mb-4">{t(problem)}</ProblemText>
      <p role="status" className="mb-4 text-sm text-gray-900 empty:hidden">
        {t(message)}
      </p>
      <div className="flex flex-col gap-4">
        {VALUE_SECTION_KEYS.map((section) => (
          <SectionForm
            // Values from a file replace what is typed.
            key={`${section}-${filled?.sections[section] ? filled.turn : 0}`}
            section={section}
            values={values}
            filled={filled?.sections[section] ?? null}
            fileName={filled?.fileName ?? ""}
          />
        ))}
      </div>
    </>
  );
};

const LISTS = {
  labour: { list: "tiers", add: "Stufe dazu" },
  surcharges: { list: "steps", add: "Länge dazu" },
  partner: { list: "extras", add: "Zusatz dazu" },
} as const;

const START: Partial<Record<ValueSection, TypedValues>> = {
  labour: { basis: "size" },
};

const SectionForm = ({
  section,
  values,
  filled,
  fileName,
}: {
  section: ValueSection;
  values: CalculationValues;
  filled: TypedValues | null;
  fileName: string;
}) => {
  const t = useT();
  const storedText = typedValues(section, values[section]);
  const storedProvenance = values.provenance[section];
  const [save, { isLoading }] = useSaveCalculationValuesMutation();
  const [typed, setTyped] = useState<TypedValues>(() => ({
    ...START[section],
    ...storedText,
    ...filled,
  }));
  const [provenance, setProvenance] = useState<TypedProvenance>(() =>
    filled
      ? // Which day the numbers are from, only the office knows.
        { source: fileName, asOf: "", assumed: false }
      : (storedProvenance ?? newProvenance())
  );
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const isEmpty = isSectionEmpty(section, values);
  const [isOpen, setIsOpen] = useState(!!filled);

  const list = section in LISTS ? LISTS[section as keyof typeof LISTS] : null;
  const count = list
    ? Math.max(rowCount(typed, list.list), section === "partner" ? 0 : 1)
    : 0;
  const errors = problem?.fields ?? {};
  const isDirty =
    JSON.stringify(sorted(typed)) !==
      JSON.stringify(sorted({ ...START[section], ...storedText })) ||
    (needsProvenance(section) &&
      !!storedProvenance &&
      JSON.stringify(provenance) !== JSON.stringify(storedProvenance));

  const set = (path: string, text: string) => {
    setTyped((before) => ({ ...before, [path]: text }));
    setIsSaved(false);
  };

  const submit = async () => {
    // Empty rows go first, so that a mistake is shown at its row.
    const compact = withoutEmptyRows(typed);
    setTyped(compact);
    const body = {
      section,
      value: valueOf(section, compact),
      provenance: needsProvenance(section) ? provenance : null,
    };
    const parsed = parseValueSection(body);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save(body);
    if ("error" in result) {
      setProblem(problemOf(result.error));
      return;
    }
    const stored = result.data!.data;
    setTyped({ ...START[section], ...typedValues(section, stored[section]) });
    setProvenance(stored.provenance[section] ?? newProvenance());
    setIsSaved(true);
  };

  const { name, help } = VALUE_SECTIONS[section];
  return (
    <Card
      title={t(name)}
      action={
        <ActionButton variant="quiet" onClick={() => setIsOpen(!isOpen)}>
          {t(isOpen ? "Zuklappen" : isEmpty ? "Eintragen" : "Ändern")}
          <span className="sr-only">: {t(name)}</span>
        </ActionButton>
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
        {isEmpty ? (
          <StatusBadge tone="warning">{t("Noch leer")}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{t("Eingetragen")}</StatusBadge>
        )}
        {storedProvenance && (
          <span>{t(describeProvenance(storedProvenance))}</span>
        )}
        {isDirty && !isOpen && (
          <span className="font-medium text-amber-900">
            {t("Nicht gespeichert")}
          </span>
        )}
      </div>
      {isOpen && (
        <div className="mt-3">
          <p className="mb-4 max-w-prose text-sm text-gray-600">{t(help)}</p>
          <ProblemText className="mb-3">
            {t(list && errors[list.list])}
          </ProblemText>
          <SectionFields
            section={section}
            count={count}
            typed={typed}
            errors={errors}
            onChange={set}
          />
          {list && (
            <div className="mt-3">
              <ActionButton
                icon={Plus}
                onClick={() =>
                  setTyped((before) => {
                    const next = { ...before };
                    for (let row = 0; row <= count; row++) {
                      for (const { path } of valueFields(section, row + 1)) {
                        if (path.startsWith(`${list.list}.${row}.`)) {
                          next[path] ??= path.endsWith(".per") ? "kwp" : "";
                        }
                      }
                    }
                    return next;
                  })
                }
              >
                {t(list.add)}
              </ActionButton>
            </div>
          )}
          {needsProvenance(section) && (
            <div className="mt-5 border-t border-gray-100 pt-4">
              <ProvenanceFields
                value={provenance}
                errors={{ source: errors.source }}
                onChange={(next) => {
                  setProvenance(next);
                  setIsSaved(false);
                }}
              />
            </div>
          )}
          <SaveRow
            isDirty={isDirty}
            isSaving={isLoading}
            isSaved={isSaved}
            problem={t(problem?.message ?? null)}
            onSave={submit}
            onDiscard={() => {
              setTyped({ ...START[section], ...storedText });
              setProvenance(storedProvenance ?? newProvenance());
              setProblem(null);
            }}
          />
        </div>
      )}
    </Card>
  );
};

/** Without empty fields and in one order, to compare. */
const sorted = (typed: TypedValues) =>
  Object.entries(withoutEmptyRows(typed))
    .filter(([, text]) => text.trim())
    .sort(([a], [b]) => (a < b ? -1 : 1));

const HEADINGS: Record<string, string> = {
  roofs: "Nach Dachart",
  tiers: "Nach Größe",
  steps: "Länge des Kabelwegs",
  small: "Aufpreise",
  boundaryKwp: "Große Anlagen",
  extras: "Was dazukommt oder wegfällt",
  private: "Privat",
  company: "Firma",
};

const SectionFields = ({
  section,
  count,
  typed,
  errors,
  onChange,
}: {
  section: ValueSection;
  count: number;
  typed: TypedValues;
  errors: Record<string, string | undefined>;
  onChange: (path: string, text: string) => void;
}) => {
  const t = useT();
  // Fields that belong together, in the order of `valueFields`.
  const groups: { key: string; fields: ReturnType<typeof valueFields> }[] = [];
  for (const field of valueFields(section, count)) {
    const first = field.path.split(".")[0];
    const key = first === "large" ? "boundaryKwp" : first;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.fields.push(field);
    else groups.push({ key, fields: [field] });
  }
  return (
    <div className="flex flex-col gap-5">
      {groups.map(({ key, fields }) => (
        <div key={key}>
          {HEADINGS[key] && (
            <h3 className="mb-2 text-sm font-semibold text-gray-900">
              {t(HEADINGS[key])}
              {(key === "tiers" || key === "roofs") &&
                (typed.basis === "roof") !== (key === "roofs") && (
                  <span className="font-normal text-gray-600">
                    {" "}
                    {t("(zählt gerade nicht)")}
                  </span>
                )}
            </h3>
          )}
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {fields.map(({ path, label, unit }) =>
              path === "basis" ? (
                <SelectField
                  key={path}
                  label={t(label)}
                  options={{ size: t("Größe der Anlage"), roof: t("Dachart") }}
                  value={typed[path] || "size"}
                  onChange={(text) => onChange(path, text)}
                />
              ) : path.endsWith(".per") ? (
                <SelectField
                  key={path}
                  label={t(label)}
                  className="sm:col-span-2"
                  options={{ kwp: t("je kWp"), flat: t("pauschal") }}
                  value={typed[path] || "kwp"}
                  onChange={(text) => onChange(path, text)}
                />
              ) : (
                <TextField
                  key={path}
                  label={
                    key === "private" || key === "company"
                      ? label.replace(/^.*?: /, "")
                      : t(label)
                  }
                  numeric={!path.endsWith(".label")}
                  unit={t(path.endsWith(".label") ? undefined : unit)}
                  value={typed[path] ?? ""}
                  error={t(errors[path])}
                  onChange={(text) => onChange(path, text)}
                />
              )
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

export default ValuesPage;
