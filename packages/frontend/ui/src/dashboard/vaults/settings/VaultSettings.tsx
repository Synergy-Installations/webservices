"use client";
import {
  useGetVaultQuery,
  useUpdateVaultMutation,
} from "@com.synergy/frontend-backend-dashboard/vaultApi";
import { ContentSettings } from "../../submits/members/ContentSettings";
import type { useStepEditing } from "../../steps/useStepEditing";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface VaultSettingsProps {
  params: { id: string; vaultId: string };
  editing: ReturnType<typeof useStepEditing>;
}

export const VaultSettings = ({ params, editing }: VaultSettingsProps) => {
  const t = useT();
  const [updateVault] = useUpdateVaultMutation();
  const { data: vault, isLoading } = useGetVaultQuery(
    { submitId: params.id, vaultId: params.vaultId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  return (
    <ContentSettings
      params={params}
      nameLabel={t("Name des Ordners")}
      content={vault?.data.vault}
      isLoading={isLoading}
      update={updateVault}
      editing={editing}
    />
  );
};

export default VaultSettings;
