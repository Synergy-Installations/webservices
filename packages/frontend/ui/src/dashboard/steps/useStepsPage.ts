"use client";

import { useOrderStepsMutation } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetSubmitMembersQuery } from "@com.synergy/frontend-backend-dashboard/membersApi";
import {
  useDeleteStepMutation,
  useGetStepsQuery,
} from "@com.synergy/frontend-backend-dashboard/stepApi";
import {
  useGetSubmitQuery,
  useUpdateSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import { movedStep } from "@com.synergy/frontend-backend-dashboard/orders/stepOrder";
import { useState } from "react";
import { answerText } from "../orders/answerText";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { stepDeleteError, stepDeleteQuestion } from "./stepDelete";
import { offersAddStep } from "./stepStates";

/**
 * What the list of steps and the page of one step need: the steps, which one
 * is current and what the user may do. Only decides what is shown — the
 * server checks every right itself.
 */
export function useStepsPage(submitId: string) {
  const { submit, isCustomer, mayEdit, maySetStep, isLoading, error } =
    useSubmitPage(submitId);
  const access = useAccess();
  const stepsQuery = useGetStepsQuery(submitId, {
    refetchOnFocus: true,
    refetchOnReconnect: true,
    refetchOnMountOrArgChange: true,
  });
  const { data: submitResponse } = useGetSubmitQuery(submitId);
  const { data: membersData } = useGetSubmitMembersQuery(submitId);

  const mayCreateProjects = access.hasRight("all:*", "submit:*");
  const mayAddStep = offersAddStep({
    mayEdit,
    isCustomer,
    mayWriteAllSteps: access.hasRight("all:*", "all:steps"),
    mayCreateProjects,
  });
  const currentStepId = (submitResponse?.data as any)?.currentStepId;
  // Same rule as canReadAllSubmitContent(…, "steps") on the server.
  const seesAllSteps = access.hasRight("all:*", "all:submits", "all:steps");

  return {
    submit,
    steps: (stepsQuery.data?.data?.steps ?? []) as any[],
    currentStepId: currentStepId ? String(currentStepId) : null,
    people: membersData?.data?.users,
    isCustomer,
    maySetStep,
    mayAddStep,
    // As on the server: "Projekte anlegen" and may add steps here.
    mayUseTemplates: mayAddStep && mayCreateProjects,
    seesAllSteps,
    // In a shorter list a step would land in the wrong place.
    mayMoveSteps: seesAllSteps && access.canManageOrder(submit),
    // Delete a step: the project's admin and "Rechte zuteilen" on it, as on
    // the server.
    mayDeleteStep: (step: unknown) =>
      access.canManageContentAccess(step as any, "steps"),
    isLoading: isLoading || stepsQuery.isLoading || access.isLoading,
    error: error ?? stepsQuery.error,
  };
}

/**
 * Makes a step the current one of the Anfrage, or none (null). With
 * `notifyCustomer` the customer gets an e-mail; `customerMail` says whether
 * it went out.
 */
export function useSetCurrentStep(submitId: string) {
  const [updateSubmit, { isLoading, isError, data }] =
    useUpdateSubmitMutation();
  return {
    isSaving: isLoading,
    failed: isError,
    customerMail: (data?.customerMail ?? null) as "sent" | "failed" | null,
    setCurrent: (stepId: string | null, notifyCustomer = false) =>
      updateSubmit({
        _id: submitId,
        currentStepId: stepId,
        ...(notifyCustomer ? { notifyCustomer: true } : {}),
      }),
  };
}

export type SetCurrentStep = ReturnType<typeof useSetCurrentStep>;

/** Moves a step one place up or down. */
export function useMoveStep(
  submitId: string,
  steps: readonly { _id?: unknown }[]
) {
  const [orderSteps, { isLoading, error }] = useOrderStepsMutation();
  return {
    isSaving: isLoading,
    error: error ? answerText(error) : null,
    move: (stepId: string, direction: "up" | "down") => {
      const stepIds = movedStep(
        steps.map((step) => String(step._id)),
        stepId,
        direction
      );
      if (stepIds && !isLoading) orderSteps({ submitId, stepIds });
    },
  };
}

export type MoveStep = ReturnType<typeof useMoveStep>;

/**
 * Deletes a step after asking (its chat and files go too). `remove` says
 * whether it is gone; `error` the reason when it is not.
 */
export function useDeleteStep(submitId: string) {
  const [deleteStep, { isLoading }] = useDeleteStepMutation();
  const [error, setError] = useState<string | null>(null);
  return {
    isDeleting: isLoading,
    error,
    remove: async (
      stepId: string,
      title: string | null | undefined,
      isCurrent: boolean
    ): Promise<boolean> => {
      if (isLoading) return false;
      if (!window.confirm(stepDeleteQuestion(title, isCurrent))) return false;
      setError(null);
      const result = await deleteStep({ submitId, stepId });
      if ("error" in result) {
        setError(stepDeleteError(result.error));
        return false;
      }
      return true;
    },
  };
}

export type DeleteStep = ReturnType<typeof useDeleteStep>;
