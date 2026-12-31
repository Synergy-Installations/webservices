"use client";

import type { HandoverFile } from "@com.synergy/frontend-backend-dashboard/api/papers";
import {
  HANDOVER_GROUP_KEYS,
  HANDOVER_GROUPS,
  type HandoverGroup,
  type HandoverItem,
} from "@com.synergy/frontend-backend-dashboard/documents/handover";
import { projectFileUrl } from "@com.synergy/frontend-backend-dashboard/documents/projectFiles";
import { useState } from "react";
import {
  buttonClasses,
  inputClasses,
  linkClasses,
} from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Tick files, step by step, and say what they are. */
export const HandoverPicker = ({
  submitId,
  files,
  chosen,
  isSaving,
  onSave,
  onClose,
}: {
  submitId: string;
  files: readonly HandoverFile[];
  chosen: readonly HandoverItem[];
  isSaving: boolean;
  onSave: (items: HandoverItem[]) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const [picked, setPicked] = useState<Record<string, HandoverGroup>>(() =>
    Object.fromEntries(chosen.map(({ filePath, group }) => [filePath, group]))
  );
  const sources = Array.from(new Set(files.map((file) => file.source)));
  const count = Object.keys(picked).length;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(
          Object.entries(picked).map(([filePath, group]) => ({
            filePath,
            group,
          }))
        );
      }}
    >
      {files.length === 0 && (
        <p className="text-sm text-gray-600">
          {t(
            "In dieser Anfrage gibt es noch keine Dateien. Laden Sie sie zuerst bei einem Schritt oder unter „Dokumente“ hoch."
          )}
        </p>
      )}
      {sources.map((source) => (
        <fieldset key={source} className="mb-3">
          <legend className="text-sm font-semibold text-gray-900">
            {source}
          </legend>
          <ul className="divide-y divide-gray-100">
            {files
              .filter((file) => file.source === source)
              .map((file) => {
                const group = picked[file.filePath];
                return (
                  <li
                    key={file.filePath}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1"
                  >
                    <label className="flex min-h-[44px] min-w-0 flex-1 basis-52 cursor-pointer items-center gap-3 text-gray-900">
                      <input
                        type="checkbox"
                        checked={!!group}
                        onChange={(event) => {
                          const next = { ...picked };
                          if (event.target.checked) {
                            next[file.filePath] = file.guess;
                          } else delete next[file.filePath];
                          setPicked(next);
                        }}
                        className="h-5 w-5 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
                      />
                      <span className="min-w-0 break-words">{file.name}</span>
                    </label>
                    <a
                      href={projectFileUrl(submitId, file)}
                      target="_blank"
                      rel="noreferrer"
                      className={`py-2 text-sm ${linkClasses}`}
                    >
                      {t("Ansehen")}
                      <span className="sr-only">: {file.name}</span>
                    </a>
                    {group && (
                      <select
                        value={group}
                        aria-label={t(`Was ist ${file.name}?`)}
                        onChange={(event) =>
                          setPicked({
                            ...picked,
                            [file.filePath]: event.target
                              .value as HandoverGroup,
                          })
                        }
                        className={`${inputClasses} sm:!w-44`}
                      >
                        {HANDOVER_GROUP_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {t(HANDOVER_GROUPS[key])}
                          </option>
                        ))}
                      </select>
                    )}
                  </li>
                );
              })}
          </ul>
        </fieldset>
      ))}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isSaving}
          className={buttonClasses("primary")}
        >
          {t(
            count === 1 ? "1 Datei übernehmen" : `${count} Dateien übernehmen`
          )}
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
};

export default HandoverPicker;
