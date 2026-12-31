"use client";
import { SingleVaultTabs } from "@com.synergy/frontend-ui/SingleVaultTabs";
import { SubmitAssetsList } from "@com.synergy/frontend-ui/SubmitAssetsList";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useGetVaultQuery } from "@com.synergy/frontend-backend-dashboard/vaultApi";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import VaultsListSidecar from "./layout/VaultsListSidecar";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface VaultSubmitAssetsProps {
  params: { id: string; vaultId: string };
}

export const VaultSubmitAssets = (props: VaultSubmitAssetsProps) => {
  const t = useT();
  const { params } = props;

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
          {t(
            "Sie können die Dateien hier ansehen. Hochladen kann nur, wer dafür freigeschaltet ist."
          )}
        </p>
      )}
      <SubmitAssetsList params={params} mayUpload={mayUpload} />
    </VaultsListSidecar>
  );
};

export default VaultSubmitAssets;
