"use client";

import { Upload } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import {
  useGetPartnersQuery,
  useGetPriceMappingQuery,
  useImportPricesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  GOODS_GROUPS,
  OFFER_GROUPS,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  ColumnMapping,
  countStates,
  IMPORT_FIELDS,
  IMPORT_STATES,
  ImportDefaults,
  ImportField,
  ImportRow,
  ImportState,
  parsePriceImport,
  reuseMapping,
} from "@com.synergy/frontend-backend-dashboard/material/priceImport";
import {
  decodeFile,
  PRICE_SOURCES,
  PriceSourceKey,
  TABLE_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/material/priceSource";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ActionButton,
  Choice,
  newProvenance,
  ProblemText,
  ProvenanceFields,
  SelectField,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { StatusBadge, StatusTone } from "../shared/page/StatusBadge";
import { buttonClasses } from "../shared/page/classes";

const KIND_LABELS = Object.fromEntries(
  Object.entries(PRICE_SOURCES).map(([key, { label }]) => [key, label])
) as Record<PriceSourceKey, string>;

const START_DEFAULTS: ImportDefaults = {
  goodsGroup: "modules",
  group: "material",
  unit: "piece",
};
const NO_MAPPING: ColumnMapping = {
  name: null,
  price: null,
  number: null,
  unit: null,
};

const RESULT_WORDS = [
  ["created", "neu angelegt"],
  ["changed", "geändert"],
  ["confirmed", "unverändert"],
  ["skipped", "ausgelassen"],
] as const;

/**
 * „Preise einlesen“: list in, say what the columns are, look at what would
 * change, take it over. Until the last button nothing is stored.
 */
export const PriceImport = () => {
  const partnersQuery = useGetPartnersQuery();
  const partners = partnersQuery.data?.data ?? [];
  const [partnerId, setPartnerId] = useState("");
  const [kind, setKind] = useState<PriceSourceKey>("file");
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>(NO_MAPPING);
  const [defaults, setDefaults] = useState(START_DEFAULTS);
  const [provenance, setProvenance] = useState(newProvenance);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [accepted, setAccepted] = useState<number[]>([]);
  const [result, setResult] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [send, { isLoading }] = useImportPricesMutation();
  const remembered = useGetPriceMappingQuery(partnerId || null).currentData
    ?.data;
  const fileId = useId();

  const read = useMemo(
    () => (content.trim() ? PRICE_SOURCES[kind].read(content) : null),
    [content, kind]
  );
  const table = read && "table" in read ? read.table : null;
  const columnKey = table?.columns.join("\n");

  // What this dealer's list looked like last time, or a first guess.
  useEffect(() => {
    if (!table) return;
    setMapping(reuseMapping(table.columns, remembered?.mapping ?? null));
    if (remembered?.defaults) setDefaults(remembered.defaults);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new head or dealer
  }, [columnKey, remembered]);

  // The preview belongs to exactly these choices.
  useEffect(() => {
    setRows(null);
    setAccepted([]);
    setProblem(null);
  }, [partnerId, kind, content, mapping, defaults, provenance]);

  const openFile = async (file: File | undefined) => {
    setResult(null);
    setFileProblem(null);
    if (!file) return;
    if (/\.(xlsx?|ods|pdf)$/i.test(file.name)) {
      setFileProblem(
        "Diese Datei lässt sich nicht direkt lesen. Bitte in Excel mit „Speichern unter“ als CSV speichern oder die Zellen kopieren und einfügen."
      );
      return;
    }
    if (file.size > TABLE_LIMITS.content) {
      setFileProblem("Die Datei ist zu groß. Bitte in Teilen einlesen.");
      return;
    }
    try {
      setContent(decodeFile(await file.arrayBuffer()));
      setFileName(file.name);
      setProvenance((before) => ({ ...before, source: file.name }));
    } catch {
      setFileProblem("Die Datei ließ sich nicht öffnen.");
    }
  };

  const request = {
    partnerId: partnerId || null,
    kind,
    content,
    mapping,
    defaults,
    provenance,
    accepted,
  };

  const run = async (apply: boolean) => {
    const parsed = parsePriceImport(request);
    if ("error" in parsed) {
      setProblem(parsed.error);
      return;
    }
    setProblem(null);
    const answer = await send({ ...request, apply });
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
      `Übernommen: ${RESULT_WORDS.filter(([key]) => applied[key])
        .map(([key, word]) => `${applied[key]} ${word}`)
        .join(", ")}.`
    );
    setContent("");
    setFileName("");
    setProvenance(newProvenance());
  };

  const counts = rows && countStates(rows);
  const toTake = counts
    ? counts.new + counts.changed + counts.same + accepted.length
    : 0;

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="empty:hidden">
        {result && (
          <span className="block rounded-lg bg-green-50 p-3 text-sm font-medium text-green-900">
            {result}
          </span>
        )}
      </p>
      <Card title="1. Preisliste">
        <div className="flex flex-col gap-4">
          <SelectField
            label="Von welchem Händler?"
            empty="Ohne Händler"
            className="sm:max-w-sm"
            options={Object.fromEntries(
              partners
                .filter(({ active }) => active)
                .map(({ _id, name }) => [_id, name])
            )}
            value={partnerId}
            onChange={setPartnerId}
          />
          <Choice
            label="Woher kommt die Liste?"
            options={KIND_LABELS}
            value={kind}
            onChange={(next) => {
              setKind(next);
              setContent("");
              setFileName("");
              setFileProblem(null);
            }}
          />
          {kind === "file" ? (
            <div>
              <input
                id={fileId}
                type="file"
                accept=".csv,.txt,.tsv,.xlsx,.xls,text/csv,text/plain"
                className="peer sr-only"
                onChange={(event) => {
                  void openFile(event.target.files?.[0]);
                  // The same file again, after it was corrected.
                  event.target.value = "";
                }}
              />
              <label
                htmlFor={fileId}
                className={buttonClasses(
                  table ? "secondary" : "primary",
                  "cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-700 peer-focus-visible:ring-offset-2"
                )}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {fileName ? "Andere Datei wählen" : "Datei wählen"}
              </label>
              {fileName && (
                <span className="ml-3 break-all text-sm text-gray-900">
                  {fileName}
                </span>
              )}
              <ProblemText className="mt-2">{fileProblem}</ProblemText>
            </div>
          ) : (
            <TextField
              label="Zellen aus Excel hier einfügen, am besten mit der Kopfzeile"
              rows={6}
              value={content}
              onChange={(value) => {
                setResult(null);
                setContent(value);
              }}
            />
          )}
          <ProblemText>{read && "error" in read && read.error}</ProblemText>
        </div>
      </Card>

      {table && (
        <Card title="2. Was steht wo?">
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {(Object.keys(IMPORT_FIELDS) as ImportField[]).map((field) => {
              const { label, required } = IMPORT_FIELDS[field];
              const column = mapping[field]
                ? table.columns.indexOf(mapping[field]!)
                : -1;
              const example =
                column >= 0 &&
                table.rows.find(({ cells }) => cells[column])?.cells[column];
              return (
                <SelectField
                  key={field}
                  label={label + (required ? "" : " (wenn vorhanden)")}
                  empty={required ? "Bitte wählen" : "Steht nicht in der Liste"}
                  options={Object.fromEntries(
                    table.columns.map((name) => [name, name])
                  )}
                  value={mapping[field] ?? ""}
                  help={
                    example
                      ? `Zum Beispiel: ${example.slice(0, 80)}`
                      : undefined
                  }
                  onChange={(value) =>
                    setMapping((before) => ({
                      ...before,
                      [field]: value || null,
                    }))
                  }
                />
              );
            })}
          </div>
          <h3 className="mb-2 mt-5 text-sm font-semibold text-gray-900">
            Neue Artikel gehören zu
          </h3>
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-3">
            <SelectField
              label="Warengruppe"
              options={GOODS_GROUPS}
              value={defaults.goodsGroup}
              onChange={(value) =>
                setDefaults({
                  ...defaults,
                  goodsGroup: value as ImportDefaults["goodsGroup"],
                })
              }
            />
            <SelectField
              label="Teil des Angebots"
              options={OFFER_GROUPS}
              value={defaults.group}
              onChange={(value) =>
                setDefaults({
                  ...defaults,
                  group: value as ImportDefaults["group"],
                })
              }
            />
            <SelectField
              label="Einheit, wenn keine dasteht"
              options={UNITS}
              value={defaults.unit}
              onChange={(value) =>
                setDefaults({
                  ...defaults,
                  unit: value as ImportDefaults["unit"],
                })
              }
            />
          </div>
          <h3 className="mb-2 mt-5 text-sm font-semibold text-gray-900">
            Woher die Preise sind
          </h3>
          <ProvenanceFields value={provenance} onChange={setProvenance} />
          <ProblemText className="mt-3">{!rows && problem}</ProblemText>
          {!rows && (
            <div className="mt-4">
              <ActionButton
                variant="primary"
                isBusy={isLoading}
                onClick={() => run(false)}
              >
                Vorschau zeigen
              </ActionButton>
            </div>
          )}
        </Card>
      )}

      {rows && (
        <Card title="3. Das würde sich ändern">
          <ImportPreview
            rows={rows}
            accepted={accepted}
            onAccept={(row, on) =>
              setAccepted((before) =>
                on ? [...before, row] : before.filter((entry) => entry !== row)
              )
            }
          />
          <ProblemText className="mt-3">{problem}</ProblemText>
          <div className="mt-4">
            {toTake ? (
              <ActionButton
                variant="primary"
                isBusy={isLoading}
                onClick={() => run(true)}
              >
                {toTake === 1
                  ? "1 Preis übernehmen"
                  : `${toTake} Preise übernehmen`}
              </ActionButton>
            ) : (
              <p className="text-sm text-gray-600">
                Es gibt nichts zu übernehmen. Bitte oben die Spalten prüfen.
              </p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
};

const TONES: Record<ImportState, StatusTone> = {
  new: "info",
  changed: "success",
  same: "neutral",
  unclear: "warning",
};
const SHOWN = 100;

const ImportPreview = ({
  rows,
  accepted,
  onAccept,
}: {
  rows: readonly ImportRow[];
  accepted: readonly number[];
  onAccept: (row: number, on: boolean) => void;
}) => {
  const counts = countStates(rows);
  const states = (Object.keys(IMPORT_STATES) as ImportState[]).filter(
    (state) => counts[state]
  );
  const [state, setState] = useState<ImportState>(
    counts.unclear ? "unclear" : (states[0] ?? "new")
  );
  const [count, setCount] = useState(SHOWN);
  const shown = rows.filter((row) => row.state === state);
  return (
    <>
      <Choice
        label="Welche Zeilen?"
        options={
          Object.fromEntries(
            states.map((key) => [key, `${IMPORT_STATES[key]} (${counts[key]})`])
          ) as Record<ImportState, string>
        }
        value={state}
        onChange={(next) => {
          setState(next);
          setCount(SHOWN);
        }}
      />
      {state === "unclear" && (
        <p className="mt-3 max-w-prose text-sm text-gray-600">
          Unklare Zeilen werden ausgelassen. Stimmt eine trotzdem, haken Sie sie
          an.
        </p>
      )}
      <ul className="mt-3 divide-y divide-gray-100">
        {shown.slice(0, count).map((row) => (
          <li key={row.row} className="flex items-start gap-3 py-2.5 text-sm">
            {row.canAccept && (
              <input
                type="checkbox"
                aria-label={`Zeile ${row.row} trotzdem übernehmen`}
                checked={accepted.includes(row.row)}
                onChange={(event) => onAccept(row.row, event.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-cyan-700"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="break-words text-gray-900">
                {row.name || "(ohne Bezeichnung)"}
              </p>
              <p className="break-words text-gray-600">
                Zeile {row.row}
                {row.number && ` · Nr. ${row.number}`}
              </p>
              {row.reason && <p className="text-amber-900">{row.reason}</p>}
            </div>
            <div className="shrink-0 text-right">
              {row.cents !== null && (
                <p className="font-semibold text-gray-900">
                  {formatCents(row.cents)}
                </p>
              )}
              {row.beforeCents !== null && row.beforeCents !== row.cents && (
                <p className="text-gray-600">
                  bisher {formatCents(row.beforeCents)}
                </p>
              )}
              {accepted.includes(row.row) && (
                <StatusBadge tone={TONES.changed}>Wird übernommen</StatusBadge>
              )}
            </div>
          </li>
        ))}
      </ul>
      {shown.length > count && (
        <ActionButton className="mt-2" onClick={() => setCount(count + SHOWN)}>
          Weitere anzeigen
        </ActionButton>
      )}
    </>
  );
};

export default PriceImport;
