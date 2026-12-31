"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { Loader2, Pencil } from "lucide-react";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/**
 * „Bearbeiten“, and while editing „Speichern“ and „Abbrechen“, above the part
 * of the step it belongs to. Only where the user may change something: name
 * and text need "Bearbeiten", files "Dokumente", people "Rechte zuteilen".
 */
export const StepEditBar = ({
  params: { id, stepId },
  part,
  isEditing,
  setIsEditing,
  onSave,
  isSaving,
  hasFailed,
  isUploading,
}: {
  params: { id: string; stepId: string };
  part: "edit" | "documents" | "assignRights";
  isEditing: boolean;
  setIsEditing: (isEditing: boolean) => void;
  onSave: () => void;
  isSaving?: boolean;
  /** The last „Speichern“ did not work; what was typed is still there. */
  hasFailed?: boolean;
  /** A file is not there yet: „Speichern“ has to wait for it. */
  isUploading?: boolean;
}) => {
  const t = useT();
  const access = useAccess();
  const { data: step } = useGetStepQuery({ submitId: id, stepId });
  const { data: submit } = useGetSubmitQuery(id);
  const content = step?.data?.step;
  const may =
    part === "assignRights"
      ? access.canManageContentAccess(content, "steps") &&
        access.contentCapabilities(content, "steps", submit?.data).assignRights
      : access.contentCapabilities(content, "steps", submit?.data)[part];
  if (!may) return null;

  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
      {isEditing && hasFailed && (
        <p role="alert" className="text-sm text-red-700 sm:mr-auto">
          {t(
            "Das Speichern hat nicht geklappt. Bitte versuchen Sie es noch einmal."
          )}
        </p>
      )}
      {isEditing && isUploading && (
        <p role="status" className="text-sm text-gray-600 sm:mr-auto">
          {t("Eine Datei wird noch hochgeladen. Danach können Sie speichern.")}
        </p>
      )}
      {isEditing ? (
        <>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => setIsEditing(false)}
            className={buttonClasses("secondary")}
          >
            {t("Abbrechen")}
          </button>
          <button
            type="button"
            disabled={isSaving || isUploading}
            onClick={onSave}
            className={buttonClasses("primary")}
          >
            {isSaving && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {t("Speichern")}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          className={buttonClasses("secondary", "sm:self-end")}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          {t("Bearbeiten")}
        </button>
      )}
    </div>
  );
};

export default StepEditBar;
