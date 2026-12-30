import VaultsList from "@com.synergy/frontend-ui/VaultsList";
import { SubmitPage } from "../submits/detail/SubmitPage";

/* eslint-disable-next-line */
export interface VaultsSubmitProps {
  params: { id: string };
}

export interface IsUpdateSubmitLoadingState {
  assets?: boolean;
  membersRights?: boolean;
}

export const VaultsSubmit = ({ params }: VaultsSubmitProps) => (
  <SubmitPage submitId={params.id}>
    <VaultsList params={params} />
  </SubmitPage>
);

export default VaultsSubmit;
