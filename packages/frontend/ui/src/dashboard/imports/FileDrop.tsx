"use client";

import { Upload } from "lucide-react";
import { useId, useState } from "react";
import { ProblemText } from "../offers/fields";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { ProgressBar } from "./ProgressBar";
import { useImportUpload } from "./useImportUpload";

const ACCEPTED =
  ".xlsx,.xlsm,.csv,.tsv,.txt,.docx,.pdf,.zip,.jpg,.jpeg,.png,.webp,.gif";

/** Files in: dropped here or chosen. Calls `onReady` with the new import. */
export const FileDrop = ({ onReady }: { onReady: (id: string) => void }) => {
  const t = useT();
  const id = useId();
  const [isOver, setIsOver] = useState(false);
  const { bring, percent, problem } = useImportUpload();
  const isBusy = percent !== null;

  const take = async (files: FileList | null) => {
    if (isBusy || !files?.length) return;
    const importId = await bring(Array.from(files));
    if (importId) onReady(importId);
  };
  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        void take(event.dataTransfer.files);
      }}
      className={`rounded-xl border-2 border-dashed p-5 text-center ${
        isOver ? "border-cyan-700 bg-cyan-50" : "border-gray-300 bg-gray-50"
      }`}
    >
      {isBusy ? (
        <div role="status" className="mx-auto max-w-sm text-sm text-gray-900">
          <p className="mb-2">{t(`Wird hochgeladen: ${percent} %`)}</p>
          <ProgressBar percent={percent} />
        </div>
      ) : (
        <>
          <input
            id={id}
            type="file"
            multiple
            accept={ACCEPTED}
            className="peer sr-only"
            onChange={(event) => {
              void take(event.target.files);
              // The same file again, after it was corrected.
              event.target.value = "";
            }}
          />
          <label
            htmlFor={id}
            className={buttonClasses(
              "primary",
              "cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-700 peer-focus-visible:ring-offset-2"
            )}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {t("Dateien wählen")}
          </label>
          <p className="mt-3 text-sm text-gray-600">
            {t(
              "oder hierher ziehen: Excel, CSV, Word, PDF, Fotos oder ein ZIP"
            )}
          </p>
        </>
      )}
      <ProblemText className="mt-3">{t(problem)}</ProblemText>
    </div>
  );
};

export default FileDrop;
