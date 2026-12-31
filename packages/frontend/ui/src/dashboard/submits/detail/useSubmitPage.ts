"use client";

import { useUser } from "@clerk/nextjs";
import { useMemo } from "react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetStepsQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useStepTexts } from "../../steps/useStepTexts";
import { getSubmitProgress } from "./submitProgress";

/**
 * What the header and the overview of an Anfrage need: the Anfrage, how far
 * it is and who is looking. Only decides what is shown — the server checks
 * every right itself.
 */
export function useSubmitPage(submitId: string) {
  const submitQuery = useGetSubmitQuery(submitId, { skip: !submitId });
  const stepsQuery = useGetStepsQuery(submitId, { skip: !submitId });
  const access = useAccess();
  const { user } = useUser();

  const submit = submitQuery.data?.data as any;
  const steps = stepsQuery.data?.data?.steps as any[] | undefined;

  // The server's rule (isSubmitOwner): the customer is who has the verified
  // e-mail address the Anfrage came from.
  const customerEmail = String(submit?.emailAddress ?? "").toLowerCase();
  const isCustomer =
    // For the company that is the customer (portal/customerCompany.ts).
    !!submit?.isForCustomer ||
    (!!customerEmail &&
      !!user?.emailAddresses?.some(
        (email) =>
          email.verification?.status === "verified" &&
          email.emailAddress.toLowerCase() === customerEmail
      ));

  // Same rule as canReadAllSubmitContent(…, "steps") on the server.
  const seesAllSteps = access.hasRight("all:*", "all:submits", "all:steps");
  const isOffice =
    access.isMontageAdmin || access.hasRight("all:*", "all:submits");
  const mayEdit = access.canEditSubmit(submit, isCustomer);

  const { textOf } = useStepTexts();
  const progress = useMemo(
    () => getSubmitProgress({ submit, steps, seesAllSteps, textOf }),
    [submit, steps, seesAllSteps, textOf]
  );

  const role = access.orderRole(isCustomer);
  return {
    submit,
    steps,
    progress,
    isLoading: submitQuery.isLoading,
    /** Steps and rights belong to the progress: no text before they are in. */
    isProgressLoading:
      submitQuery.isLoading || stepsQuery.isLoading || access.isLoading,
    error: submitQuery.error,
    /** SYNERGIE office: sees the contact of the customer. */
    isOffice,
    /** The customer who sent the Anfrage. */
    isCustomer: isCustomer && !isOffice,
    /** On which side of the Anfrage the user is. */
    role,
    /** Office or Monteur: material, work on site, papers. */
    isOnTeam: role === "office" || role === "crew",
    /** May change title and answers. */
    mayEdit,
    /** May start conversations („chats“) and folders („vaults“). */
    mayStart: (kind: "chats" | "vaults") =>
      access.canWriteSubmit(submit, kind, isCustomer),
    /** May look after the order: material, papers, extra work. */
    mayManage: access.canManageOrder(submit),
    /** As before: the title is changed by the office only. */
    mayRename: mayEdit && access.hasRight("all:status", "all:*"),
    maySetStep: access.hasRight("all:status", "all:*"),
  };
}
