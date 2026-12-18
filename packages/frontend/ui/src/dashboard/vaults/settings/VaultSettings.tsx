"use client";
import { useEffect, useState } from "react";
import { IsUpdateVaultLoadingState } from "./VaultSubmitSettings";
import {
  useGetVaultQuery,
  useUpdateVaultMutation,
} from "@com.synergy/frontend-backend-dashboard/vaultApi";
import { Types } from "mongoose";
import SumbitMembersRights from "../../submits/members/SumbitMembersRights";
import { inputClasses } from "../../shared/page/classes";

/* eslint-disable-next-line */
export interface VaultSettingsProps {
  params: { id: string; vaultId: string };
  saveVaultToggle: boolean;
  setSaveVaultToggle: (saveVaultToggle: boolean) => void;
  editVaultToggle: boolean;
  setEditVaultToggle: (editVaultToggle: boolean) => void;
  isUpdateVaultLoading: IsUpdateVaultLoadingState;
  setIsUpdateVaultLoading: React.Dispatch<
    React.SetStateAction<IsUpdateVaultLoadingState>
  >;
}

export const VaultSettings = (props: VaultSettingsProps) => {
  const {
    params,
    params: { id: submitId, vaultId },
    saveVaultToggle,
    setSaveVaultToggle,
    editVaultToggle,
    setEditVaultToggle,
    isUpdateVaultLoading,
    setIsUpdateVaultLoading,
  } = props;

  const [
    updateVault,
    { isLoading: isUpdateVaultMutationLoading, error: updateVaultMutationError },
  ] = useUpdateVaultMutation();

  const {
    data: vault,
    isLoading: isGetVaultLoading,
    error,
  } = useGetVaultQuery(
    { submitId: submitId, vaultId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  const [editVault, setEditVault] = useState<Partial<any>>({
    _id: new Types.ObjectId(vaultId),
    submitId: new Types.ObjectId(submitId),
    title: vault?.data.vault.title,
    description: vault?.data.vault.description,
  });

  useEffect(() => {
    setEditVault({
      ...editVault,
      _id: new Types.ObjectId(vaultId),
      submitId: new Types.ObjectId(submitId),
    });
  }, [vaultId, submitId]);

  useEffect(() => {
    setEditVault({
      ...editVault,
      title: vault?.data.vault.title,
      description: vault?.data.vault.description,
    });
  }, [vault]);

  useEffect(() => {
    if (saveVaultToggle) {
      // Set the loading state at the beginning in order to make sure we are handling the loading state
      // correctly in StepSingle in case other loading states from isUpdateVaultLoading are false (due to no change)
      setIsUpdateVaultLoading({
        ...isUpdateVaultLoading,
        titleDesc: true,
      });
      updateVault(editVault);
    } else {
      // This is done in case we do not have any changes and the StepSubmit useEffect
      // needs the isUpdateVaultLoading state to be updated in order to reset the saveVaultToggle
      // and editVaultToggle states
      setIsUpdateVaultLoading({
        ...isUpdateVaultLoading,
        titleDesc: false,
      });
    }
  }, [saveVaultToggle]);

  useEffect(() => {
    if (isUpdateVaultMutationLoading && !isUpdateVaultLoading.titleDesc) {
      setIsUpdateVaultLoading({
        ...isUpdateVaultLoading,
        titleDesc: true,
      });
    } else if (!isUpdateVaultMutationLoading && isUpdateVaultLoading.titleDesc) {
      setIsUpdateVaultLoading({
        ...isUpdateVaultLoading,
        titleDesc: false,
      });
    }
  }, [isUpdateVaultMutationLoading]);

  return (
    <div>
      <div className="max-w-3xl">
        {isGetVaultLoading ? (
          <div role="status" className="animate-pulse space-y-3">
            <span className="sr-only">Wird geladen…</span>
            <div className="h-6 w-48 rounded-lg bg-gray-200" />
            <div className="h-20 rounded-xl bg-gray-200" />
          </div>
        ) : editVaultToggle ? (
          <div className="space-y-4">
            <label className="block text-sm font-medium text-gray-900">
              Name des Ordners
              <input
                type="text"
                className={`${inputClasses} mt-1 font-normal`}
                value={editVault?.title ?? ""}
                onChange={(e) =>
                  setEditVault({
                    ...editVault,
                    title: e.target.value,
                  })
                }
              />
            </label>
            <label className="block text-sm font-medium text-gray-900">
              Beschreibung (freiwillig)
              <textarea
                rows={3}
                className={`${inputClasses} mt-1 font-normal`}
                value={editVault?.description ?? ""}
                onChange={(e) =>
                  setEditVault({
                    ...editVault,
                    description: e.target.value,
                  })
                }
              />
            </label>
          </div>
        ) : (
          vault?.data.vault.description && (
            <p className="text-gray-700">{vault.data.vault.description}</p>
          )
        )}
        <SumbitMembersRights
          params={params}
          submit={vault?.data.vault}
          updateSubmit={updateVault}
          isGetSubmitLoading={isGetVaultLoading}
          isUpdateSubmitMutationLoading={isUpdateVaultMutationLoading}
          saveSubmitToggle={saveVaultToggle}
          setSaveSubmitToggle={setSaveVaultToggle}
          editSubmitToggle={editVaultToggle}
          setEditSubmitToggle={setEditVaultToggle}
          isUpdateSubmitLoading={isUpdateVaultLoading}
          setIsUpdateSubmitLoading={setIsUpdateVaultLoading}
          showActions
          styles={{ containerClassName: "w-full mt-6" }}
        />
      </div>
    </div>
  );
};

export default VaultSettings;
