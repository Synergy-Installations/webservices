import { FileText, Loader2, TriangleAlert } from "lucide-react";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { buttonClasses } from "../shared/page/classes";
import type { NewFile, NewFiles } from "./useFiles";
import { useT } from "../shared/language/useT";

const STATES: Record<NewFile["state"], string> = {
  stored: "",
  waiting: "",
  uploading: "Wird hochgeladen …",
  failed: "",
};

/**
 * New files that lie nowhere yet. They stay here, also after a new start of
 * the page, until they are sorted or discarded.
 */
export const FileTray = ({
  files,
  isInSubmit,
  isBlocked,
  onSort,
}: {
  files: NewFiles;
  isInSubmit: boolean;
  /** An answer is being written. */
  isBlocked: boolean;
  onSort: () => void;
}) => {
  const t = useT();
  const { list, isUploading, discard, again } = files;
  if (!list.length) return null;
  const isSortable = list.some(
    ({ state }) => state === "stored" || state === "waiting"
  );
  return (
    <section
      aria-label={t("Neue Dateien")}
      className="shrink-0 border-t border-gray-200 bg-gray-50 px-3 py-2"
    >
      <div className="flex min-h-[44px] items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">
          {t(isInSubmit ? "Noch nicht einsortiert" : "Noch ohne Anfrage")} (
          {list.length})
        </h3>
        {isSortable && (
          <button
            type="button"
            disabled={isBlocked || isUploading}
            onClick={onSort}
            className={buttonClasses("secondary", "shrink-0")}
          >
            {t(isInSubmit ? "Einsortieren" : "Anfrage suchen")}
          </button>
        )}
      </div>
      <ul aria-live="polite" className="max-h-32 overflow-y-auto">
        {list.map((file) => (
          <li key={file.id} className="flex items-center gap-2">
            {file.state === "uploading" ? (
              <Loader2
                className="h-4 w-4 shrink-0 text-gray-500 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : file.state === "failed" ? (
              <TriangleAlert
                className="h-4 w-4 shrink-0 text-red-700"
                aria-hidden="true"
              />
            ) : (
              <FileText
                className="h-4 w-4 shrink-0 text-gray-500"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate text-gray-900" title={file.name}>
                {file.name}
              </p>
              {STATES[file.state] && (
                <p className="text-gray-600">{t(STATES[file.state])}</p>
              )}
              {file.goesAt && (
                <p className="text-gray-600">
                  {t(
                    `Wird am ${formatDay(todayInVienna(new Date(file.goesAt)))} gelöscht, wenn sie nicht einsortiert ist`
                  )}
                </p>
              )}
              {file.reason && <p className="text-red-800">{t(file.reason)}</p>}
            </div>
            {file.state === "failed" && (
              <button
                type="button"
                onClick={() => again(file)}
                aria-label={t(`${file.name} noch einmal hochladen`)}
                className={buttonClasses("quiet", "shrink-0 !px-2")}
              >
                {t("Noch einmal")}
              </button>
            )}
            {file.state !== "uploading" && (
              <button
                type="button"
                onClick={() => discard(file)}
                aria-label={t(`${file.name} verwerfen`)}
                className={buttonClasses("quiet", "shrink-0 !px-2")}
              >
                {t("Verwerfen")}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
