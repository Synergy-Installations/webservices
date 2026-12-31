"use client";

import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useChangeStepFilesMutation } from "@com.synergy/frontend-backend-dashboard/assetApi";
import { submitFileUrl } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { MutableRefObject, useEffect, useState } from "react";
import type { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";
import FileUpload from "../../shared/file-upload/FileUpload";
import { fileChanges } from "../../shared/file-upload/uploads";
import { useUploadFiles } from "../../shared/file-upload/useUploadFiles";
import FileImage from "../../shared/files/FileImage";
import { Download, FileText } from "lucide-react";
import { EmptyState } from "../../shared/page/EmptyState";
import { focusRing } from "../../shared/page/classes";
import type { SaveStep } from "../useStepEditing";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface StepAssetsListProps {
  params: { id: string; stepId: string };
  isEditing: boolean;
  saveRef: MutableRefObject<SaveStep | null>;
  setIsUploading: (isUploading: boolean) => void;
}

/**
 * The files of a step while they are edited. Starts from what is stored each
 * time it opens, so „Abbrechen“ leaves nothing behind.
 */
const StepAssetsForm = ({
  params: { id: submitId, stepId },
  saveRef,
  setIsUploading,
  stored,
}: Omit<StepAssetsListProps, "isEditing"> & { stored: AssetInterface[] }) => {
  const [changeFiles] = useChangeStepFilesMutation();
  const [files, setFiles] = useUploadFiles(stored);
  // What was there when the form opened: only the difference is saved, so
  // files that others add in the meantime stay.
  const [before] = useState(stored);
  // Files stored as "uploading" long ago never arrive: only wait for new ones.
  const isUploading = files.some(
    (file) =>
      file.status === "uploading" &&
      !before.some((asset) => asset.filePath === file.filePath)
  );

  useEffect(() => {
    setIsUploading(isUploading);
    return () => setIsUploading(false);
  }, [isUploading, setIsUploading]);

  useEffect(() => {
    saveRef.current = async () => {
      const changes = fileChanges(before, files);
      if (!changes.addAssets.length && !changes.removeAssets.length) {
        return true;
      }
      const result = await changeFiles({ submitId, stepId, ...changes });
      return !("error" in result);
    };
    return () => {
      saveRef.current = null;
    };
  });

  return (
    <FileUpload
      submitId={submitId}
      place={{ stepId }}
      files={files}
      setFiles={setFiles}
      onRemove={(file) =>
        setFiles((prev) =>
          prev.filter((other) => other.filePath !== file.filePath)
        )
      }
      storedImage={(file, className) => (
        <FileImage
          file={{
            submitId,
            kind: "step",
            itemId: stepId,
            filePath: file.filePath,
          }}
          className={className}
        />
      )}
    />
  );
};

export const StepAssetsList = (props: StepAssetsListProps) => {
  const t = useT();
  const {
    params: { id: submitId, stepId },
    isEditing,
  } = props;
  const place = { submitId, kind: "step", itemId: stepId } as const;

  const {
    data: step,
    isLoading: isGetStepLoading,
    error,
  } = useGetStepQuery(
    { submitId: submitId, stepId: stepId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  return (
    <div className="grid gap-2">
      {isEditing && !isGetStepLoading && (
        <StepAssetsForm {...props} stored={step?.data?.step?.assets ?? []} />
      )}
      {!isEditing &&
        !isGetStepLoading &&
        (error ? (
          <p role="alert" className="text-red-700">
            {t(
              "Die Dokumente konnten nicht geladen werden. Bitte laden Sie die Seite neu."
            )}
          </p>
        ) : !step?.data?.step?.assets?.length ? (
          <EmptyState icon={FileText} title={t("Noch keine Dokumente")}>
            {t(
              "Fotos, Pläne und andere Dateien zu diesem Schritt stehen hier."
            )}
          </EmptyState>
        ) : null)}
      {isGetStepLoading && (
        <div
          role="status"
          className="h-14 animate-pulse rounded-lg bg-gray-200"
        >
          <span className="sr-only">{t("Dokumente werden geladen…")}</span>
        </div>
      )}
      <div className="relative flex flex-col w-full gap-2">
        {!isEditing &&
          step?.data?.step?.assets?.map((file, index: number) => (
            <div
              key={index}
              className="flex-col md:flex md:flex-row-reverse items-center justify-between gap-2 w-full p-2 border rounded-lg"
            >
              <div className="flex justify-end items-center gap-2 w-full">
                <p
                  className={`text-sm ${file.status === "error" ? "text-red-600 dark:text-red-500" : file.status === "warning" ? "text-orange-600 dark:text-orange-500" : "text-green-600 dark:text-green-500"} `}
                >
                  {file.status === "uploading"
                    ? t("Wird hochgeladen…")
                    : file.status === "uploaded"
                      ? t("Hochgeladen")
                      : file.status === "error" && t("Fehler beim Hochladen")}
                </p>
                <a
                  href={submitFileUrl(
                    { ...place, filePath: file.filePath },
                    { download: true }
                  )}
                  aria-label={t(`„${file.name}“ herunterladen`)}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
                >
                  <Download className="h-5 w-5" aria-hidden="true" />
                </a>
              </div>
              <div className="flex items-center w-full">
                <div className="grid lg:flex gap-2 items-center">
                  {file.type?.startsWith("image/") ? (
                    <a
                      href={submitFileUrl({
                        ...place,
                        filePath: file.filePath,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t(`„${file.name}“ ansehen (neuer Tab)`)}
                      className={`rounded-lg ${focusRing}`}
                    >
                      <FileImage
                        file={{ ...place, filePath: file.filePath }}
                        className="max-w-40 rounded-lg"
                        fallback={
                          <FileText
                            className="h-10 w-10 text-gray-500"
                            aria-hidden="true"
                          />
                        }
                      />
                    </a>
                  ) : (
                    <FileText
                      className="h-10 w-10 shrink-0 text-gray-500"
                      aria-hidden="true"
                    />
                  )}
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {file.name}
                  </p>
                </div>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
};

export default StepAssetsList;
