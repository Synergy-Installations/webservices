"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useUpdateSubmitMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { withoutAdviserQuestion } from "@com.synergy/frontend-backend-dashboard/adviser/submitForm";
import { DefaultFunnel } from "@com.synergy/frontend-ui/DefaultFunnel";
import { buttonClasses } from "../../shared/page/classes";
import { EmptyState } from "../../shared/page/EmptyState";
import { FormErrorBoundary } from "./FormErrorBoundary";
import {
  mergeEditedAnswers,
  withFileAddresses,
  withoutFileAddresses,
} from "./readAnswers";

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
            <EmptyState title="Diese Angaben lassen sich hier nicht bearbeiten">
              Es ist nichts verloren gegangen. Mit „Abbrechen“ kommen Sie zurück
              zu den Angaben.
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

      <div className="sticky bottom-0 z-10 -mx-4 mt-4 border-t border-gray-200 bg-white px-4 py-3 sm:mx-0 sm:rounded-t-xl sm:border-x">
        {isError && (
          <p role="alert" className="mb-2 text-sm text-red-700">
            Das Speichern hat nicht geklappt. Ihre Änderungen stehen noch hier.
            Bitte versuchen Sie es noch einmal.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={buttonClasses("secondary", "max-sm:flex-1")}
          >
            Abbrechen
          </button>
          {!isBroken && (
            <button
              type="button"
              onClick={save}
              disabled={isLoading}
              className={buttonClasses("primary", "max-sm:flex-1")}
            >
              {isLoading && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Speichern
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AnswersForm;
