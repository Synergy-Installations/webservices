"use client";

import {
  type CustomField,
  FIELD_LIMITS,
  type FileValue,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { Loader2, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  putFileWithGrant,
  requestUploadGrant,
} from "../../../shared/upload/tokenUpload";
import { buttonClasses, linkClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/** Where a file goes: the project and, if it belongs to one, the step. */
export interface FieldUpload {
  submitId: string;
  stepId?: string;
}

export const fieldFileUrl = (submitId: string, filePath: string): string =>
  orderFileUrl({ submitId, kind: "field", itemId: submitId, filePath });

/** The files of an own field: open, add, take away. */
export const FieldFiles = ({
  field,
  files,
  upload,
  onChange,
}: {
  field: CustomField;
  files: readonly FileValue[];
  upload: FieldUpload | null;
  onChange: (files: FileValue[]) => void;
}) => {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (chosen: File[]) => {
    if (!upload || !chosen.length) return;
    setProblem(null);
    setIsBusy(true);
    const added: FileValue[] = [];
    try {
      for (const file of chosen) {
        const grant = await requestUploadGrant(
          `/api/dashboard/submits/${upload.submitId}/upload-token`,
          {
            filename: file.name,
            contentType: file.type,
            size: file.size,
            purpose: "field",
            fieldId: field.id,
            ...(upload.stepId ? { stepId: upload.stepId } : {}),
          }
        );
        await putFileWithGrant(grant, file);
        added.push({ name: file.name, filePath: `/${grant.path}` });
      }
    } catch {
      setProblem("Nicht jede Datei kam an. Bitte noch einmal versuchen.");
    }
    setIsBusy(false);
    if (added.length) onChange([...files, ...added]);
  };

  return (
    <div>
      {files.map(({ name, filePath }) => (
        <p key={filePath} className="flex items-center gap-1">
          <span className="min-w-0 break-all text-gray-900">{name}</span>
          <button
            type="button"
            onClick={() =>
              onChange(files.filter((file) => file.filePath !== filePath))
            }
            className={buttonClasses("quiet", "px-2.5")}
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{t(`${name} entfernen`)}</span>
          </button>
        </p>
      ))}
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          const chosen = Array.from(event.target.files ?? []);
          event.target.value = "";
          void add(chosen);
        }}
      />
      {files.length < FIELD_LIMITS.files && (
        <button
          type="button"
          disabled={!upload || isBusy}
          onClick={() => input.current?.click()}
          className={buttonClasses("secondary", "mt-1")}
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Paperclip className="h-4 w-4" aria-hidden="true" />
          )}
          {t(isBusy ? "Wird hochgeladen…" : "Datei hinzufügen")}
        </button>
      )}
      {problem && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </div>
  );
};

/** The files to open. */
export const FieldFileLinks = ({
  submitId,
  files,
}: {
  submitId: string;
  files: readonly FileValue[];
}) => (
  <span className="flex flex-col items-start">
    {files.map(({ name, filePath }) => (
      <a
        key={filePath}
        href={fieldFileUrl(submitId, filePath)}
        target="_blank"
        rel="noreferrer"
        className={`inline-flex min-h-[44px] items-center break-all ${linkClasses}`}
      >
        {name}
      </a>
    ))}
  </span>
);

export default FieldFiles;
