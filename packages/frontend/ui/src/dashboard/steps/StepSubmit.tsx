"use client";

import StepSingle from "./StepSingle";
import { useEffect, useState } from "react";
import { debounce } from "@com.synergy/frontend-ui/Debounce";
import StepsListSidecar from "./layout/StepsListSidecar";
import { StepEditBar } from "./StepEditBar";

/* eslint-disable-next-line */
export interface StepSubmitProps {
  params: { id: string; stepId: string };
}

export interface IsUpdateStepLoadingState {
  titleAndStatus?: boolean;
  description?: boolean;
  membersRights?: boolean;
}

export const StepSubmit = (props: StepSubmitProps) => {
  const { params } = props;

  const [saveStepToggle, setSaveStepToggle] = useState<boolean>(false);
  const [editStepToggle, setEditStepToggle] = useState<boolean>(false);
  const [isUpdateStepLoading, setIsUpdateStepLoading] =
    useState<IsUpdateStepLoadingState>({
      titleAndStatus: false,
      description: false,
    });

  const debouncedResetSaveEditStepToggle = debounce(() => {
    if (
      saveStepToggle &&
      !isUpdateStepLoading.titleAndStatus &&
      !isUpdateStepLoading.description
    ) {
      setSaveStepToggle(false);
      setEditStepToggle(false);
    } else {
      debouncedResetSaveEditStepToggle();
    }
  }, 100);

  useEffect(() => {
    debouncedResetSaveEditStepToggle();
  }, [isUpdateStepLoading]);

  return (
    <StepsListSidecar params={params}>
      <StepEditBar
        params={params}
        part="edit"
        isEditing={editStepToggle}
        setIsEditing={setEditStepToggle}
        onSave={() => setSaveStepToggle(true)}
        isSaving={
          isUpdateStepLoading.titleAndStatus || isUpdateStepLoading.description
        }
      />
      <StepSingle
        saveStepToggle={saveStepToggle}
        setSaveStepToggle={setSaveStepToggle}
        editStepToggle={editStepToggle}
        setEditStepToggle={setEditStepToggle}
        isUpdateStepLoading={isUpdateStepLoading}
        setIsUpdateStepLoading={setIsUpdateStepLoading}
        params={params}
      />
    </StepsListSidecar>
  );
};

export default StepSubmit;
