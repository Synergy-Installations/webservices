"use client";

import {
  useGetStepQuery,
  useUpdateStepMutation,
} from "@com.synergy/frontend-backend-dashboard/stepApi";
import StepEditor from "./editor/StepEditor";
import { useEffect, useState } from "react";
import { IsUpdateStepLoadingState } from "./StepSubmit";
import { Types } from "mongoose";
import { generateHTML } from "@tiptap/react";
import { extensions } from "./editor/StepEditor";
import DOMPurify from "dompurify";
import { inputClasses } from "../shared/page/classes";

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
  saveStepToggle: boolean;
  setSaveStepToggle: (saveStepToggle: boolean) => void;
  editStepToggle: boolean;
  setEditStepToggle: (editStepToggle: boolean) => void;
  isUpdateStepLoading: IsUpdateStepLoadingState;
  setIsUpdateStepLoading: React.Dispatch<
    React.SetStateAction<IsUpdateStepLoadingState>
  >;
}

export const StepSingle = (props: StepSingleProps) => {
  const {
    params,
    params: { id: submitId, stepId },
    saveStepToggle,
    setSaveStepToggle,
    editStepToggle,
    setEditStepToggle,
    isUpdateStepLoading,
    setIsUpdateStepLoading,
  } = props;

  const [
    updateStep,
    { isLoading: isUpdateStepMutationLoading, error: updateStepMutationError },
  ] = useUpdateStepMutation();

  const {
    data: step,
    isLoading: isGetStepLoading,
    error,
  } = useGetStepQuery(
    { submitId: submitId, stepId: stepId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  const [editStep, setEditStep] = useState<Partial<any>>({
    _id: new Types.ObjectId(stepId),
    submitId: new Types.ObjectId(submitId),
    title: step?.data.step.title,
    status: {
      message: step?.data.step.status?.message,
      code: step?.data.step.status?.code,
      color: step?.data.step.status?.color,
    },
  });

  useEffect(() => {
    setEditStep({
      ...editStep,
      _id: new Types.ObjectId(stepId),
      submitId: new Types.ObjectId(submitId),
    });
  }, [stepId, submitId]);

  useEffect(() => {
    setEditStep({
      ...editStep,
      title: step?.data.step.title,
      status: {
        message: step?.data.step.status?.message,
        code: step?.data.step.status?.code,
        color: step?.data.step.status?.color,
      },
    });
  }, [step]);

  useEffect(() => {
    if (
      saveStepToggle &&
      (step?.data.step.title !== editStep.title ||
        step?.data.step.status?.message !== editStep.status.message ||
        step?.data.step.status?.code !== editStep.status.code ||
        step?.data.step.status?.color !== editStep.status.color)
    ) {
      // Set the loading state at the beginning in order to make sure we are handling the loading state
      // correctly in StepSingle in case other loading states from isUpdateStepLoading are false (due to no change)
      setIsUpdateStepLoading({
        ...isUpdateStepLoading,
        titleAndStatus: true,
      });
      updateStep(editStep);
    } else {
      // This is done in case we do not have any changes and the StepSubmit useEffect
      // needs the isUpdateStepLoading state to be updated in order to reset the saveStepToggle
      // and editStepToggle states
      setIsUpdateStepLoading({
        ...isUpdateStepLoading,
        titleAndStatus: false,
      });
    }
  }, [saveStepToggle]);

  useEffect(() => {
    if (isUpdateStepMutationLoading && !isUpdateStepLoading.titleAndStatus) {
      setIsUpdateStepLoading({ ...isUpdateStepLoading, titleAndStatus: true });
    } else if (
      !isUpdateStepMutationLoading &&
      isUpdateStepLoading.titleAndStatus
    ) {
      setIsUpdateStepLoading({ ...isUpdateStepLoading, titleAndStatus: false });
    }
  }, [isUpdateStepMutationLoading]);

  if (error) {
    return (
      <p role="alert" className="py-4 text-red-700">
        Dieser Schritt konnte nicht geladen werden. Bitte laden Sie die Seite
        neu oder versuchen Sie es später noch einmal.
      </p>
    );
  }

  if (isGetStepLoading) {
    return (
      <div role="status" className="max-w-md animate-pulse space-y-2.5 py-2">
        <span className="sr-only">Beschreibung wird geladen…</span>
        <div className="h-3 rounded-full bg-gray-200" />
        <div className="h-3 w-5/6 rounded-full bg-gray-200" />
        <div className="h-3 w-2/3 rounded-full bg-gray-200" />
      </div>
    );
  }

  if (editStepToggle) {
    return (
      <div className="space-y-4">
        <label className="block text-sm font-medium text-gray-900">
          <span className="mb-1 block">Name des Schritts</span>
          <input
            type="text"
            className={inputClasses}
            value={editStep?.title ?? ""}
            onChange={(e) =>
              setEditStep({
                ...editStep,
                title: e.target.value,
              })
            }
          />
        </label>
        <label className="block text-sm font-medium text-gray-900">
          <span className="mb-1 block">
            Kurzer Hinweis <span className="font-normal">(freiwillig)</span>
          </span>
          <input
            type="text"
            className={inputClasses}
            value={editStep?.status?.message ?? ""}
            onChange={(e) =>
              setEditStep({
                ...editStep,
                status: { ...editStep.status, message: e.target.value },
              })
            }
          />
        </label>
        <div>
          <p className="mb-1 text-sm font-medium text-gray-900">Beschreibung</p>
          <StepEditor
            saveStepToggle={saveStepToggle}
            setSaveStepToggle={setSaveStepToggle}
            editStepToggle={editStepToggle}
            setEditStepToggle={setEditStepToggle}
            isUpdateStepLoading={isUpdateStepLoading}
            setIsUpdateStepLoading={setIsUpdateStepLoading}
            params={params}
          />
        </div>
      </div>
    );
  }

  const descriptionHTML = descriptionToHTML(step?.data.step.description);
  return descriptionHTML ? (
    <div
      className="format max-w-none break-words"
      dangerouslySetInnerHTML={{ __html: descriptionHTML }}
    />
  ) : (
    <p className="text-gray-600">
      Zu diesem Schritt gibt es noch keine Beschreibung.
    </p>
  );
};

export default StepSingle;
