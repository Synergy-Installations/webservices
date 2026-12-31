import { useState } from "react";
import { useGetFormQuestionsQuery } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import type { ValueTest } from "@com.synergy/frontend-backend-dashboard/builder/valueConditions";
import { testWords } from "@com.synergy/frontend-backend-dashboard/forms/conditionChoices";
import type { FormQuestions } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { questionName } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Pick } from "../builder/rules/RuleInputs";
import { TestFields } from "./ConditionEditor";
import { useT } from "../shared/language/useT";

const NONE: FormQuestions[] = [];

/** The own questionnaires with their questions; none while switched off. */
export function useFormQuestions(): FormQuestions[] {
  const { isOn } = useFeatures();
  const { data } = useGetFormQuestionsQuery(undefined, {
    skip: !isOn("questionnaires"),
  });
  return data?.data ?? NONE;
}

/** „Dach ist Flachdach“ for a Vorlage: an answer of an own questionnaire. */
export const AnswerCondition = ({
  forms,
  chosen,
  test,
  onChange,
}: {
  forms: readonly FormQuestions[];
  /** Key of the question, "" as long as none is chosen. */
  chosen: string;
  test: ValueTest;
  onChange: (key: string, test: ValueTest, words: string) => void;
}) => {
  const t = useT();
  const [picked, setPicked] = useState("");
  const form =
    forms.find(({ id }) => id === picked) ??
    forms.find(({ questions }) =>
      questions.some(({ key }) => key === chosen)
    ) ??
    forms[0];
  if (!form) {
    return (
      <span className="text-gray-600">
        {t("Es gibt noch keinen Fragebogen.")}
      </span>
    );
  }
  return (
    <>
      {forms.length > 1 && (
        <Pick
          label={t("Fragebogen")}
          value={form.id}
          options={forms.map(({ id, name }) => [id, name] as const)}
          onChange={setPicked}
        />
      )}
      <TestFields
        questions={form.questions}
        chosen={chosen}
        test={test}
        onChange={(question, next) =>
          onChange(
            question.key,
            next,
            testWords(question, questionName(question), next)
          )
        }
      />
    </>
  );
};

export default AnswerCondition;
