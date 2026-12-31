"use client";

import VaultsListSidecar from "../layout/VaultsListSidecar";
import SingleVaultTabs from "../tabs/SingleVaultTabs";
import { useStepEditing } from "../../steps/useStepEditing";
import VaultSettings from "./VaultSettings";

/* eslint-disable-next-line */
export interface VaultSubmitSettingsProps {
  params: { id: string; vaultId: string };
}

export const VaultSubmitSettings = ({ params }: VaultSubmitSettingsProps) => {
  const editing = useStepEditing();
  return (
    <VaultsListSidecar params={params}>
      <SingleVaultTabs params={params} edit={editing.bar} />
      <VaultSettings params={params} editing={editing} />
    </VaultsListSidecar>
  );
};

export default VaultSubmitSettings;
