"use client";
import { IsUpdateSubmitLoadingState } from "../../steps/StepsSubmit";
import { useState, useEffect } from "react";
import { debounce } from "@com.synergy/frontend-ui/Debounce";
import { SubmitPage } from "../detail/SubmitPage";
import { buttonClasses } from "../../shared/page/classes";
import SumbitMembersRights from "./SumbitMembersRights";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  useGetSubmitQuery,
  useUpdateSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";

/* eslint-disable-next-line */
export interface SubmitMembersProps {
  params: { id: string };
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
  STORAGE_ZONE_ACCESS_KEY: string | undefined;
}

export const SubmitMembers = (props: SubmitMembersProps) => {
  const {
    params,
    params: { id: submitId },
    STORAGE_ZONE_ACCESS_KEY,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;

  const [saveSubmitToggle, setSaveSubmitToggle] = useState<boolean>(false);
  const [editSubmitToggle, setEditSubmitToggle] = useState<boolean>(false);
  const [isUpdateSubmitLoading, setIsUpdateSubmitLoading] =
    useState<IsUpdateSubmitLoadingState>({
      membersRights: false,
    });

  const {
    data: submit,
    isLoading: isGetSubmitLoading,
    error,
  } = useGetSubmitQuery(submitId);

  const [
    updateSubmit,
    {
      isLoading: isUpdateSubmitMutationLoading,
      error: updateSubmitMutationError,
    },
  ] = useUpdateSubmitMutation();

  // "Edit" only for who may change the members: the project's admin or
  // "Rechte zuteilen". An Anfrage is never public, so there is no
  // visibility to change.
  const access = useAccess();
  const mayEdit = access.canManageSubmitMembers(submit?.data);

  const debouncedResetSaveEditSubmitToggle = debounce(() => {
    if (saveSubmitToggle && !isUpdateSubmitLoading.membersRights) {
      setSaveSubmitToggle(false);
      setEditSubmitToggle(false);
    } else {
      debouncedResetSaveEditSubmitToggle();
    }
  }, 50);

  useEffect(() => {
    debouncedResetSaveEditSubmitToggle();
  }, [isUpdateSubmitLoading]);

  return (
    <SubmitPage submitId={submitId}>
      <div className="max-w-3xl">
        <div className="mb-4 flex min-h-[44px] flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900">Personen</h2>
          {mayEdit && !editSubmitToggle && (
            <button
              type="button"
              onClick={() => setEditSubmitToggle(true)}
              className={buttonClasses("secondary")}
            >
              Bearbeiten
            </button>
          )}
        </div>
        <SumbitMembersRights
          params={params}
          submit={submit?.data}
          updateSubmit={updateSubmit}
          isGetSubmitLoading={isGetSubmitLoading}
          isUpdateSubmitMutationLoading={isUpdateSubmitMutationLoading}
          saveSubmitToggle={saveSubmitToggle}
          setSaveSubmitToggle={setSaveSubmitToggle}
          editSubmitToggle={editSubmitToggle}
          setEditSubmitToggle={setEditSubmitToggle}
          isUpdateSubmitLoading={isUpdateSubmitLoading}
          setIsUpdateSubmitLoading={setIsUpdateSubmitLoading}
          showActions
          styles={{
            containerClassName:
              "rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5",
          }}
        />
      </div>
    </SubmitPage>
  );
};

export default SubmitMembers;
