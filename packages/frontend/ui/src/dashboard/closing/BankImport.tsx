"use client";

import { useImportPaymentsMutation } from "@com.synergy/frontend-backend-dashboard/api/payments";
import type { BankAnswer } from "@com.synergy/frontend-backend-dashboard/api/payments";
import {
  BANK_COLUMNS,
  type BankColumn,
  type BankMapping,
  type BankSuggestion,
  MATCHES,
  suggestBankMapping,
} from "@com.synergy/frontend-backend-dashboard/closing/bankStatement";
import { PRICE_SOURCES } from "@com.synergy/frontend-backend-dashboard/material/priceSource";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useMemo, useState } from "react";
import { ListFile } from "../daily/ListFile";
import {
  ActionButton,
  CheckField,
  ProblemText,
  SelectField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { useT } from "../shared/language/useT";

/** Per line of the statement: ticked, and for which invoice. */
type Choices = Record<number, { isOn: boolean; invoiceId: string }>;

/** Only what is beyond doubt is ticked from the start. */
const startWith = (rows: readonly BankSuggestion[]): Choices =>
  Object.fromEntries(
    rows.map(({ row, match }) => [
      row,
      {
        isOn: match?.kind === "sure",
        invoiceId: match?.invoiceId ?? "",
      },
    ])
  );

const Line = ({
  line,
  choice,
  invoices,
  onChange,
}: {
  line: BankSuggestion;
  choice: Choices[number];
  /** Label by the id of the invoice. */
  invoices: Record<string, string>;
  onChange: (next: Choices[number]) => void;
}) => {
  const t = useT();
  return (
    <li className="py-3">
      <CheckField
        label={
          <span className="break-words">
            <strong>{formatCents(line.cents)}</strong>{" "}
            {t(
              `am ${formatDay(line.day)}${line.payer ? ` von ${line.payer}` : ""}`
            )}
            <span className="block text-gray-600">{line.purpose}</span>
          </span>
        }
        checked={choice.isOn}
        disabled={!choice.invoiceId}
        onChange={(isOn) => onChange({ ...choice, isOn })}
      />
      <div className="sm:ml-8 sm:max-w-md">
        <SelectField
          label={t("Für welche Rechnung?")}
          empty={t("Keine davon")}
          options={invoices}
          value={choice.invoiceId}
          help={t(
            line.match && line.match.invoiceId === choice.invoiceId
              ? `Vorschlag: ${MATCHES[line.match.kind]}`
              : undefined
          )}
          onChange={(invoiceId) =>
            onChange({ invoiceId, isOn: invoiceId !== "" })
          }
        />
      </div>
    </li>
  );
};

/** A bank statement: suggests, and enters only what is ticked. */
export const BankImport = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<BankMapping>({});
  const [answer, setAnswer] = useState<BankAnswer | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const [withRest, setWithRest] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [run, { isLoading }] = useImportPaymentsMutation();

  const read = useMemo(
    () => (content.trim() ? PRICE_SOURCES.file.read(content) : null),
    [content]
  );
  const table = read && "table" in read ? read.table : null;

  const look = async (text: string, columns: BankMapping) => {
    setProblem(null);
    setAnswer(null);
    const found = await run({ kind: "file", content: text, mapping: columns });
    if (found.error) {
      setProblem(problemOf(found.error).message);
      return;
    }
    const next = found.data!.data;
    setAnswer(next);
    setChoices(startWith(next.rows));
    setWithRest(false);
  };
  const open = (text: string, name: string) => {
    setResult(null);
    setProblem(null);
    setAnswer(null);
    setContent(text);
    setFileName(name);
    const first = PRICE_SOURCES.file.read(text);
    const guess = "table" in first ? suggestBankMapping(first.table) : {};
    setMapping(guess);
    if (guess.day && guess.amount) void look(text, guess);
  };

  const fresh = answer?.rows.filter(({ isKnown }) => !isKnown) ?? [];
  const known = (answer?.rows.length ?? 0) - fresh.length;
  const suggested = fresh.filter(({ match }) => match);
  const rest = fresh.filter(({ match }) => !match);
  const ticked = fresh.filter(({ row }) => choices[row]?.isOn);
  const enter = async () => {
    setProblem(null);
    const sent = await run({
      kind: "file",
      content,
      mapping,
      choices: ticked.map(({ row }) => ({
        row,
        invoiceId: choices[row].invoiceId,
      })),
    });
    if (sent.error) {
      setProblem(problemOf(sent.error).message);
      return;
    }
    setResult(
      sent.data!.data.applied === 1
        ? "1 Zahlung eingetragen."
        : `${sent.data!.data.applied ?? 0} Zahlungen eingetragen.`
    );
    setAnswer(null);
    setContent("");
    setFileName("");
  };
  const invoices = Object.fromEntries(
    (answer?.open ?? []).map((invoice) => [
      invoice.invoiceId,
      `${invoice.number} · ${invoice.customer} · ${t(`offen ${formatCents(invoice.openCents)}`)}`,
    ])
  );
  const lines = (rows: readonly BankSuggestion[]) => (
    <ul className="divide-y divide-gray-100">
      {rows.map((line) => (
        <Line
          key={line.row}
          line={line}
          choice={choices[line.row]}
          invoices={invoices}
          onChange={(next) =>
            setChoices((before) => ({ ...before, [line.row]: next }))
          }
        />
      ))}
    </ul>
  );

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
        title={t("Kontoauszug")}
        action={
          <ActionButton variant="quiet" onClick={onClose}>
            {t("Zurück zu den Zahlungen")}
          </ActionButton>
        }
      >
        <p className="mb-3 max-w-prose text-sm text-gray-600">
          {t(
            "Die Liste der Umsätze laden Sie im Online-Banking als CSV oder Excel herunter. Gespeichert wird nur, was Sie am Ende ankreuzen."
          )}
        </p>
        <ListFile name={fileName} isMain={!table} onRead={open} />
        <ProblemText className="mt-2">
          {t((read && "error" in read && read.error) || null)}
        </ProblemText>
        {table && (
          <details
            key={fileName}
            open={!(mapping.day && mapping.amount) || undefined}
            className="mt-4"
          >
            <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-gray-900">
              {t("Welche Spalte ist was?")}
            </summary>
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              {(Object.keys(BANK_COLUMNS) as BankColumn[]).map((field) => (
                <SelectField
                  key={field}
                  label={t(BANK_COLUMNS[field])}
                  empty={t("Steht nicht in der Liste")}
                  options={Object.fromEntries(
                    table.columns.map((name) => [name, name])
                  )}
                  value={mapping[field] ?? ""}
                  onChange={(value) => {
                    setAnswer(null);
                    setMapping((before) => ({
                      ...before,
                      [field]: value || undefined,
                    }));
                  }}
                />
              ))}
            </div>
          </details>
        )}
        <ProblemText className="mt-3">
          {t((!answer && problem) || null)}
        </ProblemText>
        {table && !answer && (
          <ActionButton
            className="mt-3"
            variant="primary"
            isBusy={isLoading}
            onClick={() => look(content, mapping)}
          >
            {t("Zahlungen suchen")}
          </ActionButton>
        )}
      </Card>

      {answer && (
        <Card title={t("Passende Zahlungen")}>
          <p className="text-sm text-gray-600">
            {[
              t(
                fresh.length === 1
                  ? "1 neuer Eingang"
                  : `${fresh.length} neue Eingänge`
              ),
              known && t(`${known} schon eingetragen`),
              answer.skipped &&
                t(
                  answer.skipped === 1
                    ? "1 Zeile ohne Eingang"
                    : `${answer.skipped} Zeilen ohne Eingang`
                ),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {suggested.length ? (
            lines(suggested)
          ) : (
            <p className="mt-3 text-sm text-gray-900">
              {t("Zu keiner offenen Rechnung passt ein Eingang.")}
            </p>
          )}
          {rest.length > 0 && answer.open.length > 0 && (
            <>
              <ActionButton
                variant="flush"
                className="mt-2"
                onClick={() => setWithRest(!withRest)}
              >
                {t(
                  withRest
                    ? "Andere Eingänge ausblenden"
                    : rest.length === 1
                      ? "1 anderen Eingang zeigen"
                      : `${rest.length} andere Eingänge zeigen`
                )}
              </ActionButton>
              {withRest && lines(rest)}
            </>
          )}
          <ProblemText className="mt-3">{t(problem)}</ProblemText>
          {answer.open.length > 0 && fresh.length > 0 && (
            <ActionButton
              className="mt-4 max-sm:w-full"
              variant="primary"
              disabled={!ticked.length}
              isBusy={isLoading}
              onClick={enter}
            >
              {t(
                ticked.length
                  ? ticked.length === 1
                    ? "1 Zahlung eintragen"
                    : `${ticked.length} Zahlungen eintragen`
                  : "Bitte Zahlungen ankreuzen"
              )}
            </ActionButton>
          )}
        </Card>
      )}
    </div>
  );
};

export default BankImport;
