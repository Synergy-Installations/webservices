"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { Loader2, Pencil } from "lucide-react";
import { buttonClasses } from "../shared/page/classes";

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
}: {
  params: { id: string; stepId: string };
  part: "edit" | "documents" | "assignRights";
  isEditing: boolean;
  setIsEditing: (isEditing: boolean) => void;
  onSave: () => void;
  isSaving?: boolean;
}) => {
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
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
      {isEditing ? (
        <>
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className={buttonClasses("secondary")}
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={onSave}
            className={buttonClasses("primary")}
          >
            {isSaving && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            Speichern
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          className={buttonClasses("secondary", "sm:self-end")}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          Bearbeiten
        </button>
      )}
    </div>
  );
};

export default StepEditBar;
