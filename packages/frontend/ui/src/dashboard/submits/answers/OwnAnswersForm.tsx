"use client";

import { type CSSProperties, useState } from "react";
import { useGetSubmitQuestionnaireQuery } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import {
  type AnswerErrors,
  sortAnswers,
} from "@com.synergy/frontend-backend-dashboard/forms/answers";
import type { QuestionnaireDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import type { QuestionKind } from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import {
  formVariables,
  STANDARD_FORM_LOOK,
} from "@com.synergy/frontend-backend-dashboard/forms/look";
import {
  answersOfData,
  editedData,
} from "@com.synergy/frontend-backend-dashboard/forms/submitData";
import { formWords } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { useUpdateSubmitMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import {
  type FieldContext,
  fieldId,
  QuestionField,
  useFormId,
} from "../../../ownForms/fields";
import { QueryState } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { EmptyState } from "../../shared/page/EmptyState";
import { getSubmitCreatedAt } from "../submitFilters";
import { ANSWERS_NOT_SAVED, SaveBar } from "./SaveBar";
import { useT } from "../../shared/language/useT";

interface Props {
  submitId: string;
  submit: { data?: unknown; createdAt?: unknown };
  onClose: () => void;
  onSaved: () => void;
}

/** Files, the plan and the day have their own places in the dashboard. */
const ELSEWHERE: Partial<Record<QuestionKind, string>> = {
  files: "Weitere Dateien fügen Sie unter „Dokumente“ hinzu.",
  montage: "Den Termin ändern Sie unter „Termin“.",
  pv: "Der Plan aus dem PV-Konfigurator bleibt, wie er ist.",
};

/** The office may send what is missing later, but nothing wrong. */
const NO_LIMIT_MB = 1_000_000;

const Fields = ({
  definition,
  submitId,
  submit,
  onClose,
  onSaved,
}: Props & { definition: QuestionnaireDefinition }) => {
  const t = useT();
  const id = useFormId();
  // As it was when the form was opened: a reload in the background must not
  // reset what was typed.
  const [stored] = useState(submit.data);
  const [answers, setAnswers] = useState(() => answersOfData(stored));
  const [errors, setErrors] = useState<AnswerErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [updateSubmit, { isLoading }] = useUpdateSubmitMutation();

  // The office reads it, whatever language the customer had.
  const words = formWords("de", definition.buttons);
  const received = getSubmitCreatedAt(submit) ?? new Date();
  const rules = {
    words,
    // A wish for a day was fine when it was sent.
    today: received.toISOString().slice(0, 10),
    maxFileMb: NO_LIMIT_MB,
    language: "de" as const,
  };
  const sorted = sortAnswers(definition, answers, rules);
  const context: FieldContext = {
    words,
    language: "de",
    today: rules.today,
    id,
    privacyUrl: "",
    saysFilesStay: false,
    fileState: () => ({ loading: [], problem: "" }),
    addFiles: () => {},
    loadDates: () => Promise.resolve([]),
    pv: null,
  };

  const save = async () => {
    const [first] = Object.keys(sorted.errors);
    if (first) {
      setErrors(sorted.errors);
      setProblem("Bitte die markierten Felder prüfen.");
      const field =
        document.getElementById(fieldId(id, first)) ??
        document.getElementById(fieldId(id, first.split(".")[0]));
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "center" });
      return;
    }
    setProblem(null);
    const result = await updateSubmit({
      _id: submitId,
      data: editedData(definition, stored, sorted),
    });
    if ("error" in result) setProblem(ANSWERS_NOT_SAVED);
    else onSaved();
  };

  return (
    <div>
      <div
        className="space-y-4 text-base text-gray-900"
        style={formVariables(STANDARD_FORM_LOOK) as CSSProperties}
      >
        {sorted.shown.map(({ page, questions }, index) => (
          <Card
            key={page.key}
            title={page.title.trim() || t(`Seite ${index + 1}`)}
          >
            <div className="space-y-6">
              {questions.map((question) => {
                const elsewhere = ELSEWHERE[question.kind];
                return elsewhere ? (
                  <div key={question.key}>
                    <p className="font-semibold">{question.title}</p>
                    <p className="text-sm text-gray-600">{t(elsewhere)}</p>
                  </div>
                ) : (
                  <QuestionField
                    key={question.key}
                    question={question}
                    value={answers[question.key]}
                    onChange={(value) => {
                      setAnswers((before) => ({
                        ...before,
                        [question.key]: value,
                      }));
                      setErrors({});
                      setProblem(null);
                    }}
                    errors={errors}
                    context={context}
                  />
                );
              })}
            </div>
          </Card>
        ))}
      </div>
      <SaveBar
        problem={t(problem)}
        isSaving={isLoading}
        onClose={onClose}
        onSave={save}
      />
    </div>
  );
};

/**
 * The answers of an own questionnaire as fields, with the questions the
 * customer had, even if the questionnaire asks something else by now.
 */
export const OwnAnswersForm = (props: Props) => {
  const t = useT();
  const query = useGetSubmitQuestionnaireQuery(props.submitId);
  const definition = query.data?.data;
  if (definition) return <Fields {...props} definition={definition} />;
  const isGone = (query.error as { status?: unknown } | undefined)?.status;
  return (
    <div>
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        {isGone === 404 ? (
          <EmptyState
            title={t("Diese Angaben lassen sich hier nicht bearbeiten")}
          >
            {t(
              "Den Fragebogen dazu gibt es nicht mehr. Es ist nichts verloren gegangen."
            )}
          </EmptyState>
        ) : (
          <QueryState
            query={query}
            failed={t("Die Fragen konnten nicht geladen werden.")}
          />
        )}
      </div>
      <SaveBar
        problem={null}
        isSaving={false}
        onClose={props.onClose}
        onSave={null}
      />
    </div>
  );
};

export default OwnAnswersForm;
