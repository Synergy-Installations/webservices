"use client";
import { useCallback } from "react";
import { Types } from "mongoose";
import type { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";
import { useAddAssetMutation } from "@com.synergy/frontend-backend-dashboard/assetApi";
import FileUpload from "./FileUpload";
import { useUploadFiles } from "./useUploadFiles";

/** Upload field of a folder: every file goes into the folder at once. */
export const FileUploadVault = ({
  submitId,
  vaultId,
}: {
  submitId: string;
  vaultId: string;
}) => {
  const [addAsset] = useAddAssetMutation();
  const [files, setFiles] = useUploadFiles();

  // „Hochgeladen“ only once the folder knows the file as well.
  const addToFolder = useCallback(
    (asset: AssetInterface) =>
      addAsset({
        submitId: new Types.ObjectId(submitId),
        vaultId: new Types.ObjectId(vaultId),
        asset,
      }).unwrap(),
    [addAsset, submitId, vaultId]
  );

  return (
    <FileUpload
      submitId={submitId}
      place={{ vaultId }}
      files={files}
      setFiles={setFiles}
      onStored={addToFolder}
    />
  );
};

export default FileUploadVault;
