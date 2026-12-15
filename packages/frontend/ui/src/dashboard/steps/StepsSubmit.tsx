import { SubmitPage } from "../submits/detail/SubmitPage";
import StepsList from "./StepsList";

/* eslint-disable-next-line */
export interface StepsSubmitProps {
  params: { id: string };
}

export interface IsUpdateSubmitLoadingState {
  assets?: boolean;
  membersRights?: boolean;
}

export const StepsSubmit = ({ params }: StepsSubmitProps) => (
  <SubmitPage submitId={params.id}>
    <StepsList params={params} />
  </SubmitPage>
);

export default StepsSubmit;
