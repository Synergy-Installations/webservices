"use client";

import { useState } from "react";
import { useChangeImportTableMutation } from "@com.synergy/frontend-backend-dashboard/api/imports";
import type {
  ImportQuestion,
  WordAnswers,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import { IMPORT_FIELDS } from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import { wordKey } from "@com.synergy/frontend-backend-dashboard/dataImport/values";
import { ActionButton, ProblemText, SelectField } from "../offers/fields";
import { problemOf } from "../offers/problem";
import { useT } from "../shared/language/useT";

/** Stands for „leave it empty“, which is an answer as well. */
const NOTHING = "-";
const keyOf = ({ table, field, word }: ImportQuestion) =>
  `${table}:${field}:${word}`;

/** Words of the list only a person knows; a few at once. */
export const QuestionFields = ({
  id,
  questions,
  open,
}: {
  id: string;
  questions: readonly ImportQuestion[];
  /** How many there are altogether. */
  open: number;
}) => {
  const t = useT();
  const [change, { isLoading, error }] = useChangeImportTableMutation();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const given = questions.filter((question) => answers[keyOf(question)]);

  const save = async () => {
    // One list after the other: each is stored as a whole.
    for (const table of Array.from(new Set(given.map((one) => one.table)))) {
      const words: WordAnswers = {};
      for (const question of given) {
        if (question.table !== table) continue;
        const answer = answers[keyOf(question)];
        words[question.field] = {
          ...words[question.field],
          [wordKey(question.word)]: answer === NOTHING ? "" : answer,
        };
      }
      const saved = await change({ id, table, change: { words } });
      if ("error" in saved) return;
    }
  };
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-900 sm:p-4">
      <p className="font-semibold">{t("Was ist damit gemeint?")}</p>
      {open > questions.length && (
        <p className="text-gray-700">
          {t(`Noch ${open - questions.length} weitere Fragen danach.`)}
        </p>
      )}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {questions.map((question) => (
          <SelectField
            key={keyOf(question)}
            label={`${t(IMPORT_FIELDS[question.field].label)}: „${question.word}“`}
            empty={t("Bitte wählen")}
            options={{
              ...Object.fromEntries(
                question.options.map(({ key, name }) => [key, t(name)])
              ),
              [NOTHING]: t("Leer lassen"),
            }}
            help={t(
              question.rows === 1
                ? "Steht in 1 Zeile."
                : `Steht in ${question.rows} Zeilen.`
            )}
            value={answers[keyOf(question)] ?? ""}
            disabled={isLoading}
            onChange={(value) =>
              setAnswers((before) => ({ ...before, [keyOf(question)]: value }))
            }
          />
        ))}
      </div>
      <div className="mt-3">
        <ActionButton
          isBusy={isLoading}
          disabled={!given.length}
          onClick={save}
        >
          {t("Antworten übernehmen")}
        </ActionButton>
      </div>
      <ProblemText className="mt-2">
        {t(error ? problemOf(error).message : null)}
      </ProblemText>
    </div>
  );
};
