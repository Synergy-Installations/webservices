"use client";

import { useState } from "react";
import { buttonClasses } from "../../shared/page/classes";
import { SubmitPage } from "../detail/SubmitPage";
import SubmitAssetsList from "./SubmitAssetsList";

/* eslint-disable-next-line */
export interface SubmitAssetsProps {
  params: { id: string };
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
  STORAGE_ZONE_ACCESS_KEY: string | undefined;
}

export const SubmitAssets = (props: SubmitAssetsProps) => {
  const {
    params,
    STORAGE_ZONE_ACCESS_KEY,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;

  const [isUploading, setIsUploading] = useState(false);

  return (
    <SubmitPage submitId={params.id}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900">Dateien</h2>
        <button
          type="button"
          aria-expanded={isUploading}
          onClick={() => setIsUploading(!isUploading)}
          className={buttonClasses("secondary")}
        >
          {isUploading ? "Fertig" : "Dateien hochladen"}
        </button>
      </div>
      <SubmitAssetsList
        params={params}
        editSubmitToggle={isUploading}
        setEditSubmitToggle={setIsUploading}
        STORAGE_ZONE_ACCESS_KEY={STORAGE_ZONE_ACCESS_KEY}
        STORAGE_ZONE_REGION={STORAGE_ZONE_REGION}
        STORAGE_ZONE_BASE_HOSTNAME={STORAGE_ZONE_BASE_HOSTNAME}
        STORAGE_ZONE_NAME={STORAGE_ZONE_NAME}
      />
    </SubmitPage>
  );
};

export default SubmitAssets;
