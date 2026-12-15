"use client";

import { StepEditBar } from "../StepEditBar";
import StepAssetsList from "./StepAssetsList";
import { debounce } from "@com.synergy/frontend-ui/Debounce";
import { useEffect, useState } from "react";
import StepsListSidecar from "../layout/StepsListSidecar";
import { IsUpdateStepLoadingState } from "../StepSubmit";

/* eslint-disable-next-line */
export interface StepSubmitAssetsProps {
  params: { id: string; stepId: string };
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
  STORAGE_ZONE_ACCESS_KEY: string | undefined;
}

export const StepSubmitAssets = (props: StepSubmitAssetsProps) => {
  const {
    params,
    STORAGE_ZONE_ACCESS_KEY,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;

  const [saveStepToggle, setSaveStepToggle] = useState<boolean>(false);
  const [editStepToggle, setEditStepToggle] = useState<boolean>(false);
  const [isUpdateStepLoading, setIsUpdateStepLoading] =
    useState<IsUpdateStepLoadingState>({
      titleAndStatus: false,
      description: false,
    });

  // This is a poor implementation of removing the saveStepToggle and editStepToggle
  // when the loading is done. This may cause jitter in the UI as the UI is not updated
  // synchronously.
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
  }, 50);

  useEffect(() => {
    debouncedResetSaveEditStepToggle();

    // This is used to make sure that the button gets disabled when the first
    // call to the debounce function did not trigger the reset and never will.
    setTimeout(() => {
      debouncedResetSaveEditStepToggle();
    }, 100);
  }, [isUpdateStepLoading]);

  return (
    <StepsListSidecar params={params}>
      <StepEditBar
        params={params}
        part="documents"
        isEditing={editStepToggle}
        setIsEditing={setEditStepToggle}
        onSave={() => setSaveStepToggle(true)}
        isSaving={isUpdateStepLoading.titleAndStatus}
      />
      <StepAssetsList
        params={params}
        saveStepToggle={saveStepToggle}
        setSaveStepToggle={setSaveStepToggle}
        editStepToggle={editStepToggle}
        setEditStepToggle={setEditStepToggle}
        isUpdateStepLoading={isUpdateStepLoading}
        setIsUpdateStepLoading={setIsUpdateStepLoading}
        STORAGE_ZONE_ACCESS_KEY={STORAGE_ZONE_ACCESS_KEY}
        STORAGE_ZONE_REGION={STORAGE_ZONE_REGION}
        STORAGE_ZONE_BASE_HOSTNAME={STORAGE_ZONE_BASE_HOSTNAME}
        STORAGE_ZONE_NAME={STORAGE_ZONE_NAME}
      />
    </StepsListSidecar>
  );
};

export default StepSubmitAssets;
