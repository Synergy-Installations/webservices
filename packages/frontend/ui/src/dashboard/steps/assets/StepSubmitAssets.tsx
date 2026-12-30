"use client";

import { useState } from "react";
import { StepEditBar } from "../StepEditBar";
import { useStepEditing } from "../useStepEditing";
import StepAssetsList from "./StepAssetsList";
import StepsListSidecar from "../layout/StepsListSidecar";

/* eslint-disable-next-line */
export interface StepSubmitAssetsProps {
  params: { id: string; stepId: string };
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
}

export const StepSubmitAssets = (props: StepSubmitAssetsProps) => {
  const {
    params,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;

  const { bar, saveRef } = useStepEditing();
  const [isUploading, setIsUploading] = useState(false);

  return (
    <StepsListSidecar params={params}>
      <StepEditBar
        params={params}
        part="documents"
        isUploading={isUploading}
        {...bar}
      />
      <StepAssetsList
        params={params}
        isEditing={bar.isEditing}
        saveRef={saveRef}
        setIsUploading={setIsUploading}
        STORAGE_ZONE_REGION={STORAGE_ZONE_REGION}
        STORAGE_ZONE_BASE_HOSTNAME={STORAGE_ZONE_BASE_HOSTNAME}
        STORAGE_ZONE_NAME={STORAGE_ZONE_NAME}
      />
    </StepsListSidecar>
  );
};

export default StepSubmitAssets;
