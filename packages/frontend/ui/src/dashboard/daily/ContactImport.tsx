"use client";

import { useImportContactsMutation } from "@com.synergy/frontend-backend-dashboard/api/contacts";
import {
  CONTACT_COLUMNS,
  type ContactColumn,
  type ContactImportRow,
  type ContactImportState,
  type ContactMapping,
  countImportStates,
  IMPORT_STATES,
  suggestContactMapping,
} from "@com.synergy/frontend-backend-dashboard/daily/contactImport";
import {
  PRICE_SOURCES,
  type PriceSourceKey,
} from "@com.synergy/frontend-backend-dashboard/material/priceSource";
import { useEffect, useMemo, useState } from "react";
import {
  ActionButton,
  Choice,
  ProblemText,
  SelectField,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { ListFile } from "./ListFile";
import { useT } from "../shared/language/useT";

const SHOWN = 100;

const Preview = ({ rows }: { rows: readonly ContactImportRow[] }) => {
  const t = useT();
  const counts = countImportStates(rows);
  const states = (Object.keys(IMPORT_STATES) as ContactImportState[]).filter(
    (state) => counts[state]
  );
  const [state, setState] = useState(states[0] ?? "new");
  const shown = rows.filter((row) => row.state === state);
  return (
    <>
      <Choice
        label={t("Welche Zeilen?")}
        options={
          Object.fromEntries(
            states.map((key) => [
              key,
              `${t(IMPORT_STATES[key])} (${counts[key]})`,
            ])
          ) as Record<ContactImportState, string>
        }
        value={state}
        onChange={setState}
      />
      <ul className="mt-3 divide-y divide-gray-100">
        {shown.slice(0, SHOWN).map((row) => (
          <li key={row.row} className="py-2 text-sm">
            <p className="break-words text-gray-900">
              {row.name || t("(ohne Namen)")}
              {row.detail && (
                <span className="text-gray-600"> · {t(row.detail)}</span>
              )}
            </p>
            <p className="text-gray-600">
              {t(`Zeile ${row.row}`)}
              {row.reason && (
                <span className="text-amber-900"> · {t(row.reason)}</span>
              )}
            </p>
          </li>
        ))}
      </ul>
      {shown.length > SHOWN && (
        <p className="mt-2 text-sm text-gray-600">
          {t(`Und ${shown.length - SHOWN} weitere.`)}
        </p>
      )}
    </>
  );
};

/** Contacts out of a list; until the last button nothing is stored. */
export const ContactImport = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const [kind, setKind] = useState<PriceSourceKey>("file");
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<ContactMapping>({});
  const [tag, setTag] = useState("");
  const [rows, setRows] = useState<ContactImportRow[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [send, { isLoading }] = useImportContactsMutation();

  const read = useMemo(
    () => (content.trim() ? PRICE_SOURCES[kind].read(content) : null),
    [content, kind]
  );
  const table = read && "table" in read ? read.table : null;
  const columnKey = table?.columns.join("\n");
  useEffect(() => {
    if (table) setMapping(suggestContactMapping(table.columns));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new head
  }, [columnKey]);
  // The preview belongs to exactly these choices.
  useEffect(() => {
    setRows(null);
    setProblem(null);
  }, [kind, content, mapping, tag]);

  const run = async (apply: boolean) => {
    setProblem(null);
    const answer = await send({ kind, content, mapping, tag, apply });
    if ("error" in answer) {
      setProblem(problemOf(answer.error).message);
      return;
    }
    const { rows: found, applied } = answer.data!.data;
    if (!applied) {
      setRows(found);
      return;
    }
    setResult(
      `Übernommen: ${applied.created} neu, ${applied.added} ergänzt, ${applied.same} waren schon da.`
    );
    setContent("");
    setFileName("");
  };
  const counts = rows && countImportStates(rows);
  const toTake = counts ? counts.new + counts.added : 0;

  return (
    <div className="space-y-4">
      <p role="status" className="empty:hidden">
        {result && (
          <span className="block rounded-lg bg-green-50 p-3 text-sm font-medium text-green-900">
            {t(result)}
          </span>
        )}
      </p>
      <Card
        title={t("1. Liste")}
        action={
          <ActionButton variant="quiet" onClick={onClose}>
            {t("Zurück zu den Kontakten")}
          </ActionButton>
        }
      >
        <div className="space-y-4">
          <Choice
            label={t("Woher kommt die Liste?")}
            options={{
              file: t("Datei (Excel oder CSV)"),
              paste: t("Aus Excel einfügen"),
            }}
            value={kind}
            onChange={(next) => {
              setKind(next);
              setContent("");
              setFileName("");
            }}
          />
          {kind === "file" ? (
            <ListFile
              name={fileName}
              isMain={!table}
              onRead={(text, name) => {
                setResult(null);
                setContent(text);
                setFileName(name);
              }}
            />
          ) : (
            <TextField
              label={t(
                "Zellen aus Excel hier einfügen, am besten mit der Kopfzeile"
              )}
              rows={6}
              value={content}
              onChange={(value) => {
                setResult(null);
                setContent(value);
              }}
            />
          )}
          <ProblemText>
            {t((read && "error" in read && read.error) || null)}
          </ProblemText>
        </div>
      </Card>

      {table && (
        <Card title={t("2. Was steht wo?")}>
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {(Object.keys(CONTACT_COLUMNS) as ContactColumn[]).map((field) => {
              const column = mapping[field]
                ? table.columns.indexOf(mapping[field]!)
                : -1;
              const example =
                column >= 0 &&
                table.rows.find(({ cells }) => cells[column])?.cells[column];
              return (
                <SelectField
                  key={field}
                  label={t(CONTACT_COLUMNS[field])}
                  empty={t("Steht nicht in der Liste")}
                  options={Object.fromEntries(
                    table.columns.map((name) => [name, name])
                  )}
                  value={mapping[field] ?? ""}
                  help={t(
                    example
                      ? `Zum Beispiel: ${example.slice(0, 80)}`
                      : undefined
                  )}
                  onChange={(value) =>
                    setMapping((before) => ({
                      ...before,
                      [field]: value || undefined,
                    }))
                  }
                />
              );
            })}
          </div>
          <TextField
            label={t("Markierung für alle aus dieser Liste (wenn Sie möchten)")}
            placeholder={t("z. B. Messe 2027")}
            className="mt-4 sm:max-w-sm"
            value={tag}
            onChange={setTag}
          />
          <ProblemText className="mt-3">
            {t((!rows && problem) || null)}
          </ProblemText>
          {!rows && (
            <div className="mt-4">
              <ActionButton
                variant="primary"
                isBusy={isLoading}
                onClick={() => run(false)}
              >
                {t("Vorschau zeigen")}
              </ActionButton>
            </div>
          )}
        </Card>
      )}

      {rows && (
        <Card title={t("3. Das würde geschehen")}>
          <p className="mb-3 max-w-prose text-sm text-gray-600">
            {t(
              "Was bei einem Kontakt schon steht, wird nicht geändert, nur ergänzt."
            )}
          </p>
          <Preview rows={rows} />
          <ProblemText className="mt-3">{t(problem)}</ProblemText>
          <div className="mt-4">
            {toTake ? (
              <ActionButton
                variant="primary"
                isBusy={isLoading}
                onClick={() => run(true)}
              >
                {t(
                  toTake === 1
                    ? "1 Kontakt übernehmen"
                    : `${toTake} Kontakte übernehmen`
                )}
              </ActionButton>
            ) : (
              <p className="text-sm text-gray-600">
                {t(
                  "Es gibt nichts zu übernehmen. Bitte oben die Spalten prüfen."
                )}
              </p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
};
