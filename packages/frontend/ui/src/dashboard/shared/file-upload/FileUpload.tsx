"use client";
import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";
import {
  putFileWithGrant,
  requestUploadGrant,
} from "../../../shared/upload/tokenUpload";

export interface FileUploadProps {
  /** No longer used for uploads (they go through the upload token API). */
  STORAGE_ZONE_REGION?: string | undefined;
  /** No longer used for uploads (they go through the upload token API). */
  STORAGE_ZONE_BASE_HOSTNAME?: string | undefined;
  /** Needed to build the public download URL of uploaded files. */
  STORAGE_ZONE_NAME: string | undefined;
  submitId: string;
  stepId?: string;
  assets: AssetInterface[] | undefined;
  setAssets(
    asset: AssetInterface | ((prev: { assets: AssetInterface }) => any)
  ): void;
}

export const FileUpload = (props: FileUploadProps) => {
  const { STORAGE_ZONE_NAME, submitId, stepId, assets, setAssets } = props;

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      const setStatus = (filePath: string, status: "uploaded" | "error") =>
        setAssets((prev: any) => {
          /** Gets called twice in dev - do not fall off your chair - prod only updates the elements once */
          const updatedAssets = {
            assets: [...((prev as any).assets as AssetInterface[])],
          };
          const fileIndex = updatedAssets.assets.findIndex(
            (file) => file.filePath === filePath
          );
          if (fileIndex !== -1) {
            updatedAssets.assets[fileIndex].status = status;
          }
          return updatedAssets;
        });

      acceptedFiles.forEach(async (file) => {
        // Placeholder until the API has assigned the storage path.
        let filePath = `pending-${Math.random().toString(36).substring(2, 9)}`;

        setAssets((prev) => {
          /** Gets called twice in dev - do not fall off your chair - prod only updates the elements once */
          const updatedAssets = {
            assets: [...((prev as any).assets as AssetInterface[])],
          };
          updatedAssets.assets = [
            ...updatedAssets.assets,
            {
              name: file.name,
              size: file.size,
              type: file.type,
              status: "uploading",
              filePath,
              createdAt: new Date(),
            },
          ];
          return updatedAssets;
        });

        try {
          // The API checks that the user may access this Submit; the Bunny
          // storage key never reaches the browser.
          const grant = await requestUploadGrant(
            `/api/dashboard/submits/${submitId}/upload-token`,
            {
              filename: file.name,
              contentType: file.type,
              size: file.size,
              ...(stepId ? { stepId } : {}),
            }
          );
          const placeholder = filePath;
          filePath = `/${grant.path}`;
          setAssets((prev: any) => {
            const updatedAssets = {
              assets: [...((prev as any).assets as AssetInterface[])],
            };
            const fileIndex = updatedAssets.assets.findIndex(
              (asset) => asset.filePath === placeholder
            );
            if (fileIndex !== -1) {
              updatedAssets.assets[fileIndex] = {
                ...updatedAssets.assets[fileIndex],
                filePath,
              };
            }
            return updatedAssets;
          });

          await putFileWithGrant(grant, file);
          setStatus(filePath, "uploaded");
        } catch (error) {
          setStatus(filePath, "error");
          console.error("File upload failed", error);
        }
      });
    },
    [setAssets, stepId, submitId]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  return (
    <div className="px-2">
      {/* <div {...getRootProps()}>
        // <input {...getInputProps()} />
        // <p>Drag 'n' drop some files here, or click to select files</p>
        //{" "}
      </div> */}
      <div
        {...getRootProps()}
        className="flex flex-col items-center justify-center w-full"
      >
        <input
          {...getInputProps()}
          id={stepId}
          type="file"
          className="hidden"
        />
        <label
          // htmlFor={stepId}
          className="relative flex flex-col items-center justify-center w-full h-64 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer bg-gray-50 dark:hover:bg-gray-800 dark:bg-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:hover:border-gray-500"
        >
          <div className="flex flex-col items-center justify-center pt-5 pb-6">
            <svg
              className="w-8 h-8 mb-4 text-gray-500 dark:text-gray-400"
              aria-hidden="true"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 20 16"
            >
              <path
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M13 13h3a3 3 0 0 0 0-6h-.025A5.56 5.56 0 0 0 16 6.5 5.5 5.5 0 0 0 5.207 5.021C5.137 5.017 5.071 5 5 5a4 4 0 0 0 0 8h2.167M10 15V6m0 0L8 8m2-2 2 2"
              />
            </svg>
            <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">
              <span className="font-semibold">Zum Hochladen klicken</span> oder
              Dateien hierher ziehen
            </p>
            {/* The upload route enforces this limit:
                USER_UPLOAD_MAX_BYTES.dashboard in storage/bunny.ts */}
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Alle Dateiarten, bis 500 MB pro Datei
            </p>
          </div>
        </label>
      </div>
      <div className="relative flex flex-col w-full">
        {assets?.map((file: any, index: number) => (
          <div
            key={index}
            className="flex items-center justify-between w-full p-2 bg-gray-100 dark:bg-gray-800"
          >
            <div className="grid sm:flex items-center sm:space-x-2">
              <div className="flex items-center space-x-2">
                {file.type.startsWith("image/") ? (
                  <img
                    src={
                      file.status === "uploaded"
                        ? `https://${STORAGE_ZONE_NAME}.b-cdn.net${file.filePath}`
                        : file.localUrl
                    }
                    alt=""
                    className="w-10 h-10 object-cover"
                  />
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    className="h-10"
                    id="file"
                  >
                    <path
                      fill="#000000"
                      d="M20,8.94a1.31,1.31,0,0,0-.06-.27l0-.09a1.07,1.07,0,0,0-.19-.28h0l-6-6h0a1.07,1.07,0,0,0-.28-.19l-.09,0L13.06,2H7A3,3,0,0,0,4,5V19a3,3,0,0,0,3,3H17a3,3,0,0,0,3-3V9S20,9,20,8.94ZM14,5.41,16.59,8H14ZM18,19a1,1,0,0,1-1,1H7a1,1,0,0,1-1-1V5A1,1,0,0,1,7,4h5V9a1,1,0,0,0,1,1h5Z"
                    ></path>
                  </svg>
                )}
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {file.name}
                </p>
              </div>
              <p
                className={`text-sm mt-2 min-h-[1.57rem] ${file.status === "error" ? "text-red-600 dark:text-red-500" : file.status === "warning" ? "text-orange-600 dark:text-orange-500" : "text-green-600 dark:text-green-500"} `}
              >
                {file.status === "uploading"
                  ? "Wird hochgeladen…"
                  : file.status === "uploaded"
                    ? "Hochgeladen"
                    : file.status === "error" && "Fehler beim Hochladen"}
              </p>
            </div>
            <button
              className=""
              onClick={() => {
                setAssets((prev: any) => {
                  /** Gets called twice in dev - do not fall off your chair - prod only updates the elements once */
                  const updatedAssets = {
                    assets: [...((prev as any).assets as AssetInterface[])],
                  };
                  updatedAssets.assets = updatedAssets.assets.filter(
                    (fileFilter) => fileFilter.filePath !== file.filePath
                  );
                  return updatedAssets;
                });
              }}
            >
              <svg
                className="w-6 h-6 text-gray-500 dark:text-gray-400"
                aria-hidden="true"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <path
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        ))}
      </div>
      {/* <p
        className={`text-sm mt-2 min-h-[1.57rem] ${questionElements[questionKey].form[formKey].message.type === "error" ? "text-red-600 dark:text-red-500" : questionElements[questionKey].form[formKey].message.type === "warning" ? "text-orange-600 dark:text-orange-500" : questionElements[questionKey].form[formKey].message.type === "loading" ? "text-blue-600 dark:text-blue-500" : "text-green-600 dark:text-green-500"} `}
      >
        {questionElements[questionKey].form[formKey].message.text}
      </p> */}
    </div>
  );
};

export default FileUpload;
