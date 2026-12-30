"use client";

import StepSingle from "./StepSingle";
import StepsListSidecar from "./layout/StepsListSidecar";
import { StepEditBar } from "./StepEditBar";
import { StepTasks } from "./tasks/StepTasks";
import { useStepEditing } from "./useStepEditing";

/* eslint-disable-next-line */
export interface StepSubmitProps {
  params: { id: string; stepId: string };
  /** Where the photos of the tasks are. */
  STORAGE_ZONE_NAME?: string;
}

export interface IsUpdateStepLoadingState {
  membersRights?: boolean;
}

export const StepSubmit = ({ params, STORAGE_ZONE_NAME }: StepSubmitProps) => {
  const { bar, saveRef } = useStepEditing();

  return (
    <StepsListSidecar params={params}>
      <StepEditBar params={params} part="edit" {...bar} />
      {!bar.isEditing && (
        <StepTasks params={params} STORAGE_ZONE_NAME={STORAGE_ZONE_NAME} />
      )}
      <StepSingle params={params} isEditing={bar.isEditing} saveRef={saveRef} />
    </StepsListSidecar>
  );
};

export default StepSubmit;
