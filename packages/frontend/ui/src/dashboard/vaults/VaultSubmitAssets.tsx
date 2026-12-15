"use client";
import { SingleVaultTabs } from "@com.synergy/frontend-ui/SingleVaultTabs";
import { SubmitAssetsList } from "@com.synergy/frontend-ui/SubmitAssetsList";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useGetVaultQuery } from "@com.synergy/frontend-backend-dashboard/vaultApi";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import VaultsListSidecar from "./layout/VaultsListSidecar";

/* eslint-disable-next-line */
export interface VaultSubmitAssetsProps {
  params: { id: string; vaultId: string };
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
  STORAGE_ZONE_ACCESS_KEY: string | undefined;
}

export const VaultSubmitAssets = (props: VaultSubmitAssetsProps) => {
  const {
    params,
    STORAGE_ZONE_ACCESS_KEY,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;

  // Uploading needs "Dokumente" — the server checks the same.
  const access = useAccess();
  const { data: submit } = useGetSubmitQuery(params.id);
  const { data } = useGetVaultQuery({
    submitId: params.id,
    vaultId: params.vaultId,
  });
  const vault = data?.data?.vault as ContentAccessShape | undefined;
  const isRightsLoading = access.isLoading || !vault;
  const mayUpload =
    !isRightsLoading &&
    access.contentCapabilities(vault, "assets", submit?.data).documents;

  return (
    <VaultsListSidecar params={params}>
      <SingleVaultTabs params={params} />
      {!isRightsLoading && !mayUpload && (
        <p className="mb-4 text-sm text-gray-600">
          Sie können die Dateien hier ansehen. Hochladen kann nur, wer dafür
          freigeschaltet ist.
        </p>
      )}
      <SubmitAssetsList
        params={params}
        editSubmitToggle={mayUpload}
        setEditSubmitToggle={() => undefined}
        STORAGE_ZONE_ACCESS_KEY={STORAGE_ZONE_ACCESS_KEY}
        STORAGE_ZONE_REGION={STORAGE_ZONE_REGION}
        STORAGE_ZONE_BASE_HOSTNAME={STORAGE_ZONE_BASE_HOSTNAME}
        STORAGE_ZONE_NAME={STORAGE_ZONE_NAME}
      />
    </VaultsListSidecar>
  );
};

export default VaultSubmitAssets;
