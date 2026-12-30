"use client";

import StepSingle from "./StepSingle";
import StepsListSidecar from "./layout/StepsListSidecar";
import { StepEditBar } from "./StepEditBar";
import { StepTasks } from "./tasks/StepTasks";
import { useStepEditing } from "./useStepEditing";

/* eslint-disable-next-line */
export interface StepSubmitProps {
  params: { id: string; stepId: string };
}

export interface IsUpdateStepLoadingState {
  membersRights?: boolean;
}

export const StepSubmit = ({ params }: StepSubmitProps) => {
  const { bar, saveRef } = useStepEditing();

  return (
    <StepsListSidecar params={params}>
      <StepEditBar params={params} part="edit" {...bar} />
      {!bar.isEditing && <StepTasks params={params} />}
      <StepSingle params={params} isEditing={bar.isEditing} saveRef={saveRef} />
    </StepsListSidecar>
  );
};

export default StepSubmit;
