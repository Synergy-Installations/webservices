"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetSubmitMembersQuery } from "@com.synergy/frontend-backend-dashboard/membersApi";
import { useGetStepsQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import {
  useGetSubmitQuery,
  useUpdateSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useSubmitPage } from "../submits/detail/useSubmitPage";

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

  // As on the server (canWriteSubmit for steps): admins, "all:steps", members
  // with "Schreiben" and the customer who sent the Anfrage.
  const mayAddStep = mayEdit || access.hasRight("all:*", "all:steps");
  const currentStepId = (submitResponse?.data as any)?.currentStepId;

  return {
    submit,
    steps: (stepsQuery.data?.data?.steps ?? []) as any[],
    currentStepId: currentStepId ? String(currentStepId) : null,
    people: membersData?.data?.users,
    isCustomer,
    maySetStep,
    mayAddStep,
    // As on the server: "Projekte anlegen" and may add steps here.
    mayUseTemplates: mayAddStep && access.hasRight("all:*", "submit:*"),
    // Same rule as canReadAllSubmitContent(…, "steps") on the server.
    seesAllSteps: access.hasRight("all:*", "all:submits", "all:steps"),
    isLoading: isLoading || stepsQuery.isLoading || access.isLoading,
    error: error ?? stepsQuery.error,
  };
}

/** Makes a step the current one of the Anfrage, or none (null). */
export function useSetCurrentStep(submitId: string) {
  const [updateSubmit, { isLoading, isError }] = useUpdateSubmitMutation();
  return {
    isSaving: isLoading,
    failed: isError,
    setCurrent: (stepId: string | null) =>
      updateSubmit({ _id: submitId, currentStepId: stepId }),
  };
}

export type SetCurrentStep = ReturnType<typeof useSetCurrentStep>;
