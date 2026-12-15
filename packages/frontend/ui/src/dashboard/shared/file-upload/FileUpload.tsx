"use client";
import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Upload } from "lucide-react";
import { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";

export interface FileUploadProps {
  // Use empty string for Frankfurt, DE region
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
  STORAGE_ZONE_ACCESS_KEY: string | undefined;
  submitId: string;
  stepId?: string;
  assets: AssetInterface[] | undefined;
  setAssets(
    asset: AssetInterface | ((prev: { assets: AssetInterface }) => any)
  ): void;
}

export const FileUpload = (props: FileUploadProps) => {
  const {
    STORAGE_ZONE_ACCESS_KEY,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
    submitId,
    stepId,
    assets,
    setAssets,
  } = props;

  const HOSTNAME =
    STORAGE_ZONE_REGION !== "de"
      ? `${STORAGE_ZONE_REGION}.${STORAGE_ZONE_BASE_HOSTNAME}`
      : STORAGE_ZONE_BASE_HOSTNAME;
  console.log("STORAGE_ZONE_REGION", STORAGE_ZONE_REGION);

  // const STORAGE_ZONE_NAME =
  //   questionElements[questionKey].form[formKey].options.upload.storageZoneName;
  // const FILENAME_TO_UPLOAD = "filenameyouwishtouse.txt";
  // const FILE_PATH = "/path/to/your/file/upload.txt";
  // const ACCESS_KEY = "YOUR_BUNNY_STORAGE_API_KEY";

  // const uploadFile = async () => {
  //   const readStream = fs.createReadStream(FILE_PATH);

  //   const options = {
  //     method: "PUT",
  //     host: HOSTNAME,
  //     path: `/${STORAGE_ZONE_NAME}/${FILENAME_TO_UPLOAD}`,
  //     headers: {
  //       AccessKey: ACCESS_KEY,
  //       "Content-Type": "application/octet-stream",
  //     },
  //   };

  //   const req = https.request(options, (res) => {
  //     res.on("data", (chunk) => {
  //       console.log(chunk.toString("utf8"));
  //     });
  //   });

  //   req.on("error", (error) => {
  //     console.error(error);
  //   });

  //   readStream.pipe(req);
  // };

  // const main = async () => {
  //   await uploadFile();
  // };

  // main();

  const onDrop = useCallback((acceptedFiles: File[]) => {
    console.log("acceptedFiles", acceptedFiles);
    acceptedFiles.forEach((file) => {
      const reader = new FileReader();

      reader.onabort = () => console.log("file reading was aborted");
      reader.onerror = () => console.log("file reading has failed");
      reader.onload = async () => {
        const binaryStr = reader.result;
        console.log(binaryStr);

        const fileName = `/user-upload/dashboard/${submitId}${stepId && `-${stepId}`}/synergy-upload-${Math.random().toString(36).substring(2, 7)}-${file.name}`;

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
              filePath: encodeURI(fileName),
              createdAt: new Date(),
            },
          ];
          /** Used for when mulptiple = false */
          //  else if (
          //   questionElements[questionKey].form[formKey].type === "radio"
          // ) {
          //   /** Radio - only one option can be selected */
          //   form.selected.selectedOptions = [
          //     questionElements[questionKey].form[formKey].options[optionKey]
          //       .title,
          //   ];
          //   form.selected.selectedOptionsUid = [optionKey];
          // }
          /** Used when removing files */
          // else {
          //   /** Remove selectedOptions which only works for checkbox (radio cannot detect deselection) */
          //   form.selected.selectedOptions =
          //     form.selected.selectedOptions.filter(
          //       (option: string) =>
          //         option !==
          //         questionElements[questionKey].form[formKey].options[optionKey]
          //           .title
          //     );
          //   form.selected.selectedOptionsUid =
          //     form.selected.selectedOptionsUid.filter(
          //       (option: string) => option !== optionKey
          //     );
          //   // if (
          //   //   form.selected[selectedOptionIndex]
          //   //     .selectedOptions.length === 0
          //   // ) {
          //   //   form.selected.splice(
          //   //     selectedOptionIndex,
          //   //     1
          //   //   );
          //   // }
          // }
          return updatedAssets;
        });

        const response = await fetch(
          `https://${HOSTNAME}/${STORAGE_ZONE_NAME}${fileName}`,
          {
            method: "PUT",
            headers: {
              AccessKey: STORAGE_ZONE_ACCESS_KEY || "",
              "Content-Type": "application/octet-stream",
            },
            body: binaryStr,
          }
        );

        if (response.ok) {
          setAssets((prev: any) => {
            /** Gets called twice in dev - do not fall off your chair - prod only updates the elements once */
            const updatedAssets = {
              assets: [...((prev as any).assets as AssetInterface[])],
            };

            const fileIndex = updatedAssets.assets.findIndex(
              (file) => file.filePath === fileName
            );
            if (fileIndex !== -1) {
              updatedAssets.assets[fileIndex].status = "uploaded";
            }
            return updatedAssets;
          });
        } else {
          setAssets((prev: any) => {
            /** Gets called twice in dev - do not fall off your chair - prod only updates the elements once */
            const updatedAssets = {
              assets: [...((prev as any).assets as AssetInterface[])],
            };

            const fileIndex = updatedAssets.assets.findIndex(
              (file) => file.filePath === fileName
            );
            if (fileIndex !== -1) {
              updatedAssets.assets[fileIndex].status = "error";
            }
            return updatedAssets;
          });
          console.error("File upload failed");
        }
      };
      reader.readAsArrayBuffer(file);
    });
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  return (
    <div>
      {/* <div {...getRootProps()}>
        // <input {...getInputProps()} />
        // <p>Drag 'n' drop some files here, or click to select files</p>
        //{" "}
      </div> */}
      <div
        {...getRootProps()}
        className="flex w-full flex-col items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700 focus-visible:ring-offset-2"
      >
        <input
          {...getInputProps()}
          id={stepId}
          type="file"
          className="hidden"
        />
        <label
          // htmlFor={stepId}
          className={`relative flex min-h-[8.5rem] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${isDragActive ? "border-cyan-700 bg-cyan-50" : "border-gray-300 bg-white hover:border-cyan-700 hover:bg-cyan-50"}`}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-cyan-50 text-cyan-800">
            <Upload className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-gray-900">
            <span className="sm:hidden">Foto oder Datei auswählen</span>
            <span className="hidden sm:inline">
              Dateien auswählen oder hierher ziehen
            </span>
          </span>
          {/* The upload route enforces this limit:
              USER_UPLOAD_MAX_BYTES.dashboard in storage/bunny.ts */}
          <span className="text-xs text-gray-600">
            Alle Dateiarten, bis 500 MB pro Datei
          </span>
        </label>
      </div>
      <div className="relative mt-2 flex w-full flex-col gap-2" aria-live="polite">
        {assets?.map((file: any, index: number) => (
          <div
            key={index}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2"
          >
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                {file.type.startsWith("image/") ? (
                  <img
                    src={
                      file.status === "uploaded"
                        ? `https://${STORAGE_ZONE_NAME}.b-cdn.net${file.filePath}`
                        : file.localUrl
                    }
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    className="h-10 shrink-0"
                    id="file"
                  >
                    <path
                      fill="#000000"
                      d="M20,8.94a1.31,1.31,0,0,0-.06-.27l0-.09a1.07,1.07,0,0,0-.19-.28h0l-6-6h0a1.07,1.07,0,0,0-.28-.19l-.09,0L13.06,2H7A3,3,0,0,0,4,5V19a3,3,0,0,0,3,3H17a3,3,0,0,0,3-3V9S20,9,20,8.94ZM14,5.41,16.59,8H14ZM18,19a1,1,0,0,1-1,1H7a1,1,0,0,1-1-1V5A1,1,0,0,1,7,4h5V9a1,1,0,0,0,1,1h5Z"
                    ></path>
                  </svg>
                )}
                <p className="min-w-0 text-sm text-gray-900 [overflow-wrap:anywhere]">
                  {file.name}
                </p>
              </div>
              <p
                className={`mt-1 text-sm ${file.status === "error" ? "text-red-700" : file.status === "uploading" ? "text-gray-600" : "text-green-800"}`}
              >
                {file.status === "uploading"
                  ? "Wird hochgeladen…"
                  : file.status === "uploaded"
                    ? "Hochgeladen"
                    : file.status === "error" &&
                      "Das hat nicht geklappt. Bitte wählen Sie die Datei noch einmal aus."}
              </p>
              {file.status === "uploading" && (
                <span
                  className="mt-1 block h-1.5 w-full animate-pulse rounded-full bg-cyan-700/60"
                  aria-hidden="true"
                />
              )}
            </div>
            <button
              type="button"
              aria-label={`${file.name} entfernen`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700"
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
