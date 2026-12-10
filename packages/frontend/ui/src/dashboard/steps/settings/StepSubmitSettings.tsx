"use client";
import { useEffect, useState } from "react";
import { IsUpdateStepLoadingState } from "../StepSubmit";
import { debounce } from "../../../shared/utils/debounce/Debounce";
import StepsListSidecar from "../layout/StepsListSidecar";
import SingleStepTabs from "../tabs/SingleStepTabs";
import StepSettings from "./StepSettings";
import StepDelete from "./StepDelete";
import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";

/* eslint-disable-next-line */
export interface StepSubmitSettingsProps {
  params: { id: string; stepId: string };
}

export const StepSubmitSettings = (props: StepSubmitSettingsProps) => {
  const { params } = props;

  const [saveStepToggle, setSaveStepToggle] = useState<boolean>(false);
  const [editStepToggle, setEditStepToggle] = useState<boolean>(false);
  const [stepsListOpen, setStepsListOpen] = useState(false);
  const [isUpdateStepLoading, setIsUpdateStepLoading] =
    useState<IsUpdateStepLoadingState>({
      membersRights: false,
    });

  // This page only edits who sees the step: "Edit" only for who may change
  // that (the project's admin or "Rechte zuteilen" on the step).
  const access = useAccess();
  const { data: step } = useGetStepQuery({
    submitId: params.id,
    stepId: params.stepId,
  });
  const mayEdit = access.canManageContentAccess(step?.data?.step, "steps");

  const debouncedResetSaveEditStepToggle = debounce(() => {
    if (saveStepToggle && !isUpdateStepLoading.membersRights) {
      setSaveStepToggle(false);
      setEditStepToggle(false);
    } else {
      debouncedResetSaveEditStepToggle();
    }
  }, 50);

  useEffect(() => {
    debouncedResetSaveEditStepToggle();
  }, [isUpdateStepLoading]);

  return (
    <>
      <StepsListSidecar
        params={params}
        stepsListOpen={stepsListOpen}
        setStepsListOpen={setStepsListOpen}
      >
        <div className="w-full border-l border-gray-200">
          <SingleStepTabs
            params={params}
            SingleStepTabsEdit={
              mayEdit
                ? {
                    saveStepToggle: saveStepToggle,
                    setSaveStepToggle: setSaveStepToggle,
                    editStepToggle: editStepToggle,
                    setEditStepToggle: setEditStepToggle,
                    isUpdateStepLoading: isUpdateStepLoading,
                    setIsUpdateStepLoading: setIsUpdateStepLoading,
                  }
                : undefined
            }
          />
          <StepSettings
            params={params}
            saveStepToggle={saveStepToggle}
            setSaveStepToggle={setSaveStepToggle}
            editStepToggle={editStepToggle}
            setEditStepToggle={setEditStepToggle}
            isUpdateStepLoading={isUpdateStepLoading}
            setIsUpdateStepLoading={setIsUpdateStepLoading}
          />
          {/* Deleting needs the same right as changing who sees the step. */}
          {mayEdit && (
            <StepDelete
              submitId={params.id}
              stepId={params.stepId}
              title={step?.data?.step?.title}
            />
          )}
        </div>
      </StepsListSidecar>
    </>
  );
};

export default StepSubmitSettings;
