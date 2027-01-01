"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import {
  importUrls,
  useGetImportRowsQuery,
  useTellImportMutation,
} from "@com.synergy/frontend-backend-dashboard/api/imports";
import {
  type ImportRunView,
  PREVIEW_PAGE,
  ROW_STATES,
  type RowState,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import {
  ActionButton,
  Choice,
  Hint,
  ProblemText,
  QueryState,
  SelectField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { useDownload } from "../shared/files/useDownload";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { PreviewRowItem } from "./PreviewRowItem";
import { QuestionFields } from "./QuestionFields";
import { countLines } from "./texts";

/** What becomes of each row, and „Übernehmen“. */
export const PreviewCard = ({
  run,
  discard,
}: {
  run: ImportRunView;
  discard: React.ReactNode;
}) => {
  const t = useT();
  const [table, setTable] = useState("");
  const [state, setState] = useState<RowState | "all">("all");
  const [page, setPage] = useState(0);
  const on = run.tables.filter(({ isOn }) => isOn);
  const query = useGetImportRowsQuery({
    id: run._id,
    table: on.some(({ id }) => id === table) ? table : "",
    state: state === "all" ? "" : state,
    page,
  });
  const [tell, { isLoading, error }] = useTellImportMutation();
  const file = useDownload("Die Datei konnte nicht geladen werden.");
  const data = query.data?.data;
  if (!data) {
    return (
      <Card title={t("Vorschau")}>
        <QueryState
          query={query}
          failed={t("Die Vorschau konnte nicht geladen werden.")}
        />
      </Card>
    );
  }
  const { counts, rows, total, questions, openQuestions, obstacles } = data;
  const lines = countLines(t, data.targets);
  const states = (Object.keys(ROW_STATES) as RowState[]).filter(
    (key) => counts[key] > 0
  );
  const pages = Math.ceil(total / PREVIEW_PAGE);
  const show = (next: RowState | "all") => {
    setState(next);
    setPage(0);
  };
  return (
    <Card title={t("Vorschau")} highlight>
      <div className="flex flex-col gap-4">
        {lines.length ? (
          <dl className="divide-y divide-gray-100 text-sm">
            {lines.map(({ target, name, text }) => (
              <div key={target} className="flex justify-between gap-4 py-1.5">
                <dt className="min-w-0 break-words text-gray-900">{name}</dt>
                <dd className="shrink-0 font-medium text-gray-900">{text}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-gray-700">
            {t(
              "Im Moment gibt es nichts zu übernehmen. Bitte oben die Spalten prüfen."
            )}
          </p>
        )}
        {obstacles.length > 0 && (
          <Hint title={t("Das fehlt noch")}>
            <ul className="space-y-1">
              {obstacles.map((text) => (
                <li key={text}>{t(text)}</li>
              ))}
            </ul>
          </Hint>
        )}
        {questions.length > 0 && (
          <QuestionFields
            key={questions.map(({ word }) => word).join("\n")}
            id={run._id}
            questions={questions}
            open={openQuestions}
          />
        )}
        {on.length > 1 && (
          <SelectField
            className="sm:max-w-sm"
            label={t("Welche Liste?")}
            empty={t("Alle")}
            options={Object.fromEntries(on.map(({ id, name }) => [id, name]))}
            value={table}
            onChange={(next) => {
              setTable(next);
              setPage(0);
            }}
          />
        )}
        {states.length > 1 && (
          <Choice
            label={t("Welche Zeilen?")}
            options={
              Object.fromEntries([
                ["all", t("Alle")],
                ...states.map((key) => [
                  key,
                  `${t(ROW_STATES[key])} (${counts[key]})`,
                ]),
              ]) as Record<RowState | "all", string>
            }
            value={state}
            onChange={show}
          />
        )}
        <ul
          aria-busy={query.isFetching}
          className={`divide-y divide-gray-100 ${query.isFetching ? "opacity-60" : ""}`}
        >
          {rows.map((row) => (
            <PreviewRowItem
              key={`${row.table}:${row.row}`}
              id={run._id}
              row={row}
              table={run.tables.find(({ id }) => id === row.table)!}
            />
          ))}
        </ul>
        {!rows.length && (
          <p className="text-sm text-gray-600">{t("Keine solchen Zeilen.")}</p>
        )}
        {pages > 1 && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-700">
            <ActionButton
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              {t("Zurück")}
            </ActionButton>
            <span className="tabular-nums">
              {t(`Seite ${page + 1} von ${pages}`)}
            </span>
            <ActionButton
              disabled={page + 1 >= pages}
              onClick={() => setPage(page + 1)}
            >
              {t("Weiter")}
            </ActionButton>
          </div>
        )}
        {counts.error > 0 && (
          <div className="text-sm text-gray-700">
            <p className="max-w-prose">
              {t(
                "Zeilen mit Fehlern bleiben weg. Sie können sie hier richtigstellen, oder herunterladen und später noch einmal bringen."
              )}
            </p>
            <div className="mt-2">
              <ActionButton
                icon={Download}
                isBusy={file.isBusy}
                onClick={() =>
                  file.open(
                    importUrls.problems(run._id),
                    "Zeilen mit Fehlern.csv"
                  )
                }
              >
                {t("Zeilen mit Fehlern herunterladen")}
              </ActionButton>
            </div>
            <ProblemText className="mt-2">{t(file.problem)}</ProblemText>
          </div>
        )}
        <div className="border-t border-gray-100 pt-4">
          <p className="mb-3 max-w-prose text-sm text-gray-600">
            {t(
              "Beim Übernehmen bekommt niemand eine E-Mail oder Mitteilung. Danach können Sie alles wieder zurücknehmen."
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton
              variant="primary"
              isBusy={isLoading}
              disabled={!lines.length || obstacles.length > 0}
              onClick={() => tell({ id: run._id, step: { do: "apply" } })}
            >
              {t("Übernehmen")}
            </ActionButton>
            {discard}
          </div>
          <ProblemText className="mt-2">
            {t(error ? problemOf(error).message : null)}
          </ProblemText>
        </div>
      </div>
    </Card>
  );
};
