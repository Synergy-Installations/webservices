"use client";
import {
  useCallback,
  useId,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useDropzone } from "react-dropzone";
import { FileText, Upload, X } from "lucide-react";
import type { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";
import {
  putFileWithGrant,
  requestUploadGrant,
} from "../../../shared/upload/tokenUpload";
import { storedFileOf, type UploadFile } from "./uploads";
import { useT } from "../language/useT";

export interface FileUploadProps {
  submitId: string;
  /** Where the files go; the server checks „Dokumente“ there. */
  place: { stepId?: string; chatId?: string; vaultId?: string };
  files: UploadFile[];
  setFiles: Dispatch<SetStateAction<UploadFile[]>>;
  /**
   * Runs once a file is in the storage, before it counts as „Hochgeladen“:
   * if it throws, the file has not arrived.
   */
  onStored?: (file: AssetInterface) => Promise<unknown>;
  /** Without it, files cannot be taken out again. */
  onRemove?: (file: UploadFile) => void;
  /** Picture of a file that is stored already. */
  storedImage?: (file: UploadFile, className: string) => ReactNode;
}

const imageClasses = "h-10 w-10 shrink-0 rounded-lg object-cover";

const FileSymbol = () => (
  <FileText className="h-8 w-8 shrink-0 text-gray-500" aria-hidden="true" />
);

const FilePreview = ({
  file,
  storedImage,
}: {
  file: UploadFile;
  storedImage: FileUploadProps["storedImage"];
}) => {
  if (!file.type?.startsWith("image/")) return <FileSymbol />;
  if (file.previewUrl) {
    return <img src={file.previewUrl} alt="" className={imageClasses} />;
  }
  return <>{storedImage?.(file, imageClasses) ?? <FileSymbol />}</>;
};

const STATUS_TEXT: Record<string, string> = {
  uploading: "Wird hochgeladen…",
  uploaded: "Hochgeladen",
  error: "Das hat nicht geklappt. Bitte wählen Sie die Datei noch einmal aus.",
};

const STATUS_COLOR: Record<string, string> = {
  uploading: "text-gray-600",
  uploaded: "text-green-800",
  error: "text-red-700",
};

/** The field to choose files and, below it, what became of them. */
export const FileUpload = ({
  submitId,
  place: { stepId, chatId, vaultId },
  files,
  setFiles,
  onStored,
  onRemove,
  storedImage,
}: FileUploadProps) => {
  const t = useT();
  const inputId = useId();

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      acceptedFiles.forEach(async (file) => {
        // Placeholder until the API has assigned the storage path.
        let filePath = `pending-${Math.random().toString(36).substring(2, 11)}`;
        const change = (patch: Partial<UploadFile>, path = filePath) =>
          setFiles((prev) =>
            prev.map((entry) =>
              entry.filePath === path ? { ...entry, ...patch } : entry
            )
          );
        const upload: UploadFile = {
          name: file.name,
          size: file.size,
          type: file.type,
          status: "uploading",
          filePath,
          createdAt: new Date(),
          previewUrl: file.type.startsWith("image/")
            ? URL.createObjectURL(file)
            : undefined,
        };
        setFiles((prev) => [...prev, upload]);

        try {
          // The API checks the rights; the Bunny storage key never reaches
          // the browser.
          const grant = await requestUploadGrant(
            `/api/dashboard/submits/${submitId}/upload-token`,
            {
              filename: file.name,
              contentType: file.type,
              size: file.size,
              stepId,
              chatId,
              vaultId,
            }
          );
          const placeholder = filePath;
          filePath = `/${grant.path}`;
          change({ filePath }, placeholder);

          await putFileWithGrant(grant, file);
          await onStored?.(
            storedFileOf({ ...upload, filePath, status: "uploaded" })
          );
          change({ status: "uploaded" });
        } catch (error) {
          change({ status: "error" });
          console.error("File upload failed", error);
        }
      });
    },
    [chatId, onStored, setFiles, stepId, submitId, vaultId]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  return (
    <div>
      <div
        {...getRootProps()}
        className="flex w-full flex-col items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700 focus-visible:ring-offset-2"
      >
        <input
          {...getInputProps()}
          id={inputId}
          type="file"
          className="hidden"
        />
        <label
          className={`relative flex min-h-[8.5rem] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${isDragActive ? "border-cyan-700 bg-cyan-50" : "border-gray-300 bg-white hover:border-cyan-700 hover:bg-cyan-50"}`}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-cyan-50 text-cyan-800">
            <Upload className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-gray-900">
            <span className="sm:hidden">{t("Foto oder Datei auswählen")}</span>
            <span className="hidden sm:inline">
              {t("Dateien auswählen oder hierher ziehen")}
            </span>
          </span>
          {/* The upload route enforces this limit:
              USER_UPLOAD_MAX_BYTES.dashboard in storage/bunny.ts */}
          <span className="text-xs text-gray-600">
            {t("Alle Dateiarten, bis 500 MB pro Datei")}
          </span>
        </label>
      </div>
      <ul
        className="relative mt-2 flex w-full flex-col gap-2"
        aria-live="polite"
      >
        {files.map((file, index) => (
          <li
            key={index}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2"
          >
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <FilePreview file={file} storedImage={storedImage} />
                <p className="min-w-0 text-sm text-gray-900 [overflow-wrap:anywhere]">
                  {file.name}
                </p>
              </div>
              <p
                className={`mt-1 text-sm ${STATUS_COLOR[file.status] ?? "text-gray-600"}`}
              >
                {t(STATUS_TEXT[file.status])}
              </p>
              {file.status === "uploading" && (
                <span
                  className="mt-1 block h-1.5 w-full animate-pulse rounded-full bg-cyan-700/60"
                  aria-hidden="true"
                />
              )}
            </div>
            {onRemove && (
              <button
                type="button"
                aria-label={t(`${file.name} entfernen`)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700"
                onClick={() => onRemove(file)}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default FileUpload;
