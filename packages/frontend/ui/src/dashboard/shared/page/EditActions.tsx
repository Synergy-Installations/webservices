import { Loader2 } from "lucide-react";
import { buttonClasses } from "./classes";

/** „Abbrechen“ and „Speichern“ below a form (`bar` of `useStepEditing`). */
export const EditActions = ({
  isEditing,
  isSaving,
  hasFailed,
  setIsEditing,
  onSave,
}: {
  isEditing: boolean;
  isSaving: boolean;
  /** The last „Speichern“ did not work; what was typed is still there. */
  hasFailed: boolean;
  setIsEditing: (isEditing: boolean) => void;
  onSave: () => void;
}) =>
  isEditing ? (
    <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 pt-4">
      {hasFailed && (
        <p role="alert" className="text-sm text-red-700 sm:mr-auto">
          Nicht gespeichert. Ihre Eingaben sind noch da.
        </p>
      )}
      <button
        type="button"
        disabled={isSaving}
        onClick={() => setIsEditing(false)}
        className={buttonClasses("secondary")}
      >
        Abbrechen
      </button>
      <button
        type="button"
        disabled={isSaving}
        onClick={onSave}
        className={buttonClasses("primary")}
      >
        {isSaving && (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        )}
        Speichern
      </button>
    </div>
  ) : null;
