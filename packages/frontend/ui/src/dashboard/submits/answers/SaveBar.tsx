import { Loader2 } from "lucide-react";
import { buttonClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/** „Abbrechen“ and „Speichern“ of the answers; stays at the bottom. */
export const SaveBar = ({
  problem,
  isSaving,
  onClose,
  onSave,
}: {
  problem: string | null;
  isSaving: boolean;
  onClose: () => void;
  /** Null: there is nothing one could save. */
  onSave: (() => void) | null;
}) => {
  const t = useT();
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-4 border-t border-gray-200 bg-white px-4 py-3 sm:mx-0 sm:rounded-t-xl sm:border-x">
      {problem && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {problem}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("secondary", "max-sm:flex-1")}
        >
          {t("Abbrechen")}
        </button>
        {onSave && (
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            className={buttonClasses("primary", "max-sm:flex-1")}
          >
            {isSaving && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {t("Speichern")}
          </button>
        )}
      </div>
    </div>
  );
};

export const ANSWERS_NOT_SAVED =
  "Das Speichern hat nicht geklappt. Ihre Änderungen stehen noch hier. Bitte versuchen Sie es noch einmal.";

export default SaveBar;
