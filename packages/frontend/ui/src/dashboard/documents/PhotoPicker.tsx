"use client";

import {
  type ProjectFile,
  projectFileUrl,
} from "@com.synergy/frontend-backend-dashboard/documents/projectFiles";
import { FileImage } from "../shared/files/FileImage";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** The photos of the Anfrage that are not on the paper yet; a tap adds one. */
export const PhotoPicker = ({
  submitId,
  files,
  onPick,
}: {
  submitId: string;
  files: readonly ProjectFile[];
  onPick: (file: ProjectFile) => void;
}) => {
  const t = useT();
  if (!files.length) {
    return (
      <p className="text-sm text-gray-600">
        {t(
          "Keine weiteren Fotos. Hier stehen Fotos aus der Anfrage, den Schritten, Aufgaben und Zusatzleistungen (JPG oder PNG)."
        )}
      </p>
    );
  }
  const sources = Array.from(new Set(files.map((file) => file.source)));
  return (
    <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-3">
      {sources.map((source) => (
        <div key={source}>
          <p className="mb-1 text-sm text-gray-600">{source}</p>
          <ul className="flex flex-wrap gap-2">
            {files
              .filter((file) => file.source === source)
              .map((file) => (
                <li key={file.filePath}>
                  <button
                    type="button"
                    onClick={() => onPick(file)}
                    className={`block h-20 w-20 overflow-hidden rounded-lg border border-gray-300 bg-white text-xs text-gray-600 hover:border-cyan-700 ${focusRing}`}
                  >
                    <FileImage
                      file={projectFileUrl(submitId, file)}
                      className="h-full w-full object-cover"
                      fallback={
                        <span aria-hidden="true" className="break-all">
                          {file.name.slice(0, 30)}
                        </span>
                      }
                    />
                    <span className="sr-only">
                      {t(`Foto ${file.name} hinzufügen`)}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
};

export default PhotoPicker;
