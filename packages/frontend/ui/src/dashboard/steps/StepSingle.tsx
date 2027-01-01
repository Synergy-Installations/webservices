"use client";

import {
  useGetStepQuery,
  useUpdateStepMutation,
} from "@com.synergy/frontend-backend-dashboard/stepApi";
import StepEditor, { extensions } from "./editor/StepEditor";
import { MutableRefObject, useEffect, useRef, useState } from "react";
import { Editor, generateHTML } from "@tiptap/react";
import _ from "lodash";
import DOMPurify from "dompurify";
import { inputClasses } from "../shared/page/classes";
import { stepNote } from "./stepStates";
import type { SaveStep } from "./useStepEditing";
import { useT } from "../shared/language/useT";

/** The description as HTML; empty if there is none or it cannot be read. */
const descriptionToHTML = (description: any): string => {
  if (!description) return "";
  try {
    return DOMPurify.sanitize(generateHTML(description, extensions));
  } catch {
    return "";
  }
};

/* eslint-disable-next-line */
export interface StepSingleProps {
  params: { id: string; stepId: string };
  isEditing: boolean;
  saveRef: MutableRefObject<SaveStep | null>;
}

/**
 * Name, note and text of a step while they are edited. Starts from what is
 * stored each time it opens, so „Abbrechen“ leaves nothing behind.
 */
const StepForm = ({
  params: { id: submitId, stepId },
  saveRef,
  step,
}: Pick<StepSingleProps, "params" | "saveRef"> & { step: any }) => {
  const t = useT();
  const [updateStep] = useUpdateStepMutation();
  const [title, setTitle] = useState<string>(step?.title ?? "");
  const [note, setNote] = useState<string>(stepNote(step));

  // The text as it was when the editor opened. Saving compares with this and
  // not with the stored text: the editor adds its own details (e.g. the
  // alignment), so the two differ even if nobody changed anything.
  const text = useRef<{ editor: Editor; opened: unknown } | null>(null);
  const [onEditor] = useState(() => (editor: Editor) => {
    text.current = { editor, opened: editor.getJSON() };
  });

  useEffect(() => {
    saveRef.current = async () => {
      const description = text.current?.editor.getJSON();
      const changes = {
        ...(title !== (step?.title ?? "") ? { title } : {}),
        ...(note !== stepNote(step)
          ? {
              status: {
                message: note,
                code: step?.status?.code,
                color: step?.status?.color,
              },
            }
          : {}),
        ...(description && !_.isEqual(text.current?.opened, description)
          ? { description }
          : {}),
      };
      if (!Object.keys(changes).length) return true;
      const result = await updateStep({ _id: stepId, submitId, ...changes });
      return !("error" in result);
    };
    return () => {
      saveRef.current = null;
    };
  });

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium text-gray-900">
        <span className="mb-1 block">{t("Name des Schritts")}</span>
        <input
          type="text"
          className={inputClasses}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium text-gray-900">
        <span className="mb-1 block">
          {t("Kurzer Hinweis")}{" "}
          <span className="font-normal">{t("(freiwillig)")}</span>
        </span>
        <input
          type="text"
          className={inputClasses}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div>
        <p className="mb-1 text-sm font-medium text-gray-900">
          {t("Beschreibung")}
        </p>
        <StepEditor content={step?.description || ""} onEditor={onEditor} />
      </div>
    </div>
  );
};

export const StepSingle = ({ params, isEditing, saveRef }: StepSingleProps) => {
  const t = useT();
  const {
    data: step,
    isLoading: isGetStepLoading,
    error,
  } = useGetStepQuery(
    { submitId: params.id, stepId: params.stepId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  if (error) {
    return (
      <p role="alert" className="py-4 text-red-700">
        {t(
          "Dieser Schritt konnte nicht geladen werden. Bitte laden Sie die Seite neu oder versuchen Sie es später noch einmal."
        )}
      </p>
    );
  }

  if (isGetStepLoading) {
    return (
      <div role="status" className="max-w-md animate-pulse space-y-2.5 py-2">
        <span className="sr-only">{t("Beschreibung wird geladen…")}</span>
        <div className="h-3 rounded-full bg-gray-200" />
        <div className="h-3 w-5/6 rounded-full bg-gray-200" />
        <div className="h-3 w-2/3 rounded-full bg-gray-200" />
      </div>
    );
  }

  if (isEditing) {
    return (
      <StepForm params={params} saveRef={saveRef} step={step?.data.step} />
    );
  }

  const descriptionHTML = descriptionToHTML(step?.data.step.description);
  return descriptionHTML ? (
    <div
      className="format max-w-none break-words [&_ul]:!pl-6"
      dangerouslySetInnerHTML={{ __html: descriptionHTML }}
    />
  ) : (
    <p className="text-gray-600">
      {t("Zu diesem Schritt gibt es noch keine Beschreibung.")}
    </p>
  );
};

export default StepSingle;
