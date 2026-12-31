"use client";

import { useCallback, useRef, useState } from "react";
import { useUpdateSubmitMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { withoutAdviserQuestion } from "@com.synergy/frontend-backend-dashboard/adviser/submitForm";
import { DefaultFunnel } from "@com.synergy/frontend-ui/DefaultFunnel";
import { EmptyState } from "../../shared/page/EmptyState";
import { FormErrorBoundary } from "./FormErrorBoundary";
import {
  mergeEditedAnswers,
  withFileAddresses,
  withoutFileAddresses,
} from "./readAnswers";
import { ANSWERS_NOT_SAVED, SaveBar } from "./SaveBar";
import { useT } from "../../shared/language/useT";

const FORM_CONFIG = {
  format: {
    useKey: true,
    useStrings: false,
    useSelected: true,
    useUidAsKey: true,
  },
};

const FORM_UI = {
  progressContainerClassNames: "hidden",
  sectionContainerClassNames: "space-y-10",
};

/** The questionnaire as a form. Nothing is saved before „Speichern“. */
export const AnswersForm = ({
  submitId,
  data,
  onClose,
  onSaved,
}: {
  submitId: string;
  /** The stored answers. */
  data: any;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const t = useT();
  // The answers when the form was opened: a reload in the background must
  // not reset what was typed.
  const [stored] = useState(() => withFileAddresses(data, submitId));
  const [editable] = useState(() => withoutAdviserQuestion(stored));
  const edited = useRef<Record<string, any> | null>(null);
  const [isBroken, setIsBroken] = useState(false);
  const [updateSubmit, { isLoading, isError }] = useUpdateSubmitMutation();

  const keepAnswers = useCallback((elements: any) => {
    edited.current = elements;
  }, []);

  const save = async () => {
    if (!edited.current) return;
    const result = await updateSubmit({
      _id: submitId,
      data: withoutFileAddresses(mergeEditedAnswers(stored, edited.current)),
    });
    if (!("error" in result)) onSaved();
  };

  return (
    <div>
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <FormErrorBoundary
          onError={() => setIsBroken(true)}
          fallback={
            <EmptyState
              title={t("Diese Angaben lassen sich hier nicht bearbeiten")}
            >
              {t(
                "Es ist nichts verloren gegangen. Mit „Abbrechen“ kommen Sie zurück zu den Angaben."
              )}
            </EmptyState>
          }
        >
          <DefaultFunnel
            questionElementsRaw={editable}
            config={FORM_CONFIG}
            ui={FORM_UI}
            questionPresentation="scroll"
          >
            {keepAnswers}
          </DefaultFunnel>
        </FormErrorBoundary>
      </div>

      <SaveBar
        problem={t(isError ? ANSWERS_NOT_SAVED : null)}
        isSaving={isLoading}
        onClose={onClose}
        onSave={isBroken ? null : save}
      />
    </div>
  );
};

export default AnswersForm;
