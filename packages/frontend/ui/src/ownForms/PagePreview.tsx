"use client";

import { useState } from "react";
import type { ShownDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import type { FormCompany } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { formWords } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { type FieldContext, QuestionField, useFormId } from "./fields";
import { FormSheet } from "./FormSheet";
import type { PvServer } from "./pvServer";
import { trialDates } from "./trial";

/**
 * One page of a questionnaire with everything on it, also what visitors only
 * see sometimes: for the editor, next to what is being changed.
 */
export const PagePreview = ({
  definition,
  page: key,
  marked,
  company,
  today,
  pv = null,
  conditionText,
}: {
  definition: ShownDefinition;
  page: string;
  /** Key of the question that is being changed. */
  marked: string | null;
  company: FormCompany;
  today: string;
  pv?: PvServer | null;
  /** „nur, wenn …“ for a question, "" if it is always there. */
  conditionText: (question: string) => string;
}) => {
  const id = useFormId();
  const words = formWords(definition.language, definition.buttons);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const page =
    definition.pages.find((entry) => entry.key === key) ?? definition.pages[0];
  const isLast = page === definition.pages.at(-1);
  const context: FieldContext = {
    words,
    language: definition.language,
    today,
    id,
    privacyUrl: company.privacyUrl,
    saysFilesStay: company.saysFilesStay,
    fileState: () => ({ loading: [], problem: "" }),
    addFiles: () => {},
    loadDates: () => Promise.resolve(trialDates(today)),
    pv,
  };
  return (
    <FormSheet definition={definition} company={company}>
      {page.title && <h2 className="text-xl font-bold">{page.title}</h2>}
      {page.text && (
        <p className="mt-2 whitespace-pre-line text-gray-700">{page.text}</p>
      )}
      <div className="mt-5 space-y-6">
        {page.questions.map((question) => {
          const condition = conditionText(question.key);
          return (
            <div
              key={question.key}
              className={
                question.key === marked
                  ? "rounded-sm outline-dashed outline-2 outline-offset-8 outline-[color:var(--form-color)]"
                  : undefined
              }
            >
              {condition && (
                <p className="mb-1 text-sm italic text-gray-600">{condition}</p>
              )}
              <QuestionField
                question={question}
                value={answers[question.key]}
                onChange={(value) =>
                  setAnswers((before) => ({ ...before, [question.key]: value }))
                }
                errors={{}}
                context={context}
              />
            </div>
          );
        })}
      </div>
      {/* Only a picture of the button. */}
      <div className="mt-6" aria-hidden="true">
        <span className="inline-flex min-h-[2.75rem] items-center rounded-[var(--form-radius)] bg-[color:var(--form-color)] px-6 py-2 font-semibold text-white">
          {words(isLast ? "send" : "next")}
        </span>
      </div>
    </FormSheet>
  );
};

export default PagePreview;
