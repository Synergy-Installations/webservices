"use client";

import { useState } from "react";
import { StepEditBar } from "../StepEditBar";
import { useStepEditing } from "../useStepEditing";
import StepAssetsList from "./StepAssetsList";
import StepsListSidecar from "../layout/StepsListSidecar";

/* eslint-disable-next-line */
export interface StepSubmitAssetsProps {
  params: { id: string; stepId: string };
}

export const StepSubmitAssets = (props: StepSubmitAssetsProps) => {
  const { params } = props;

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
      />
    </StepsListSidecar>
  );
};

export default StepSubmitAssets;
