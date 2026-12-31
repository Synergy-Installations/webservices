import { Check, Loader2 } from "lucide-react";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/**
 * The end of a part of the settings page: „Speichern“ as soon as something
 * is different, then „Gespeichert“. A problem stays until the next try.
 */
export const SaveRow = ({
  isDirty,
  isSaving,
  isSaved,
  problem,
  onSave,
  onDiscard,
  children,
}: {
  isDirty: boolean;
  isSaving: boolean;
  isSaved: boolean;
  problem: string | null;
  onSave: () => void;
  onDiscard: () => void;
  /** Rare actions at the end. */
  children?: React.ReactNode;
}) => {
  const t = useT();
  return (
    <div className="mt-4 empty:hidden">
      {problem && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {isDirty && (
          <>
            <button
              type="button"
              onClick={onSave}
              disabled={isSaving}
              className={buttonClasses("primary")}
            >
              {isSaving && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {t("Speichern")}
            </button>
            <button
              type="button"
              onClick={onDiscard}
              disabled={isSaving}
              className={buttonClasses("quiet")}
            >
              {t("Verwerfen")}
            </button>
          </>
        )}
        {/* Always there, so that a screen reader hears the change. */}
        <p role="status" className="text-sm font-medium text-green-800">
          {isSaved && !isDirty && (
            <span className="inline-flex min-h-[44px] items-center gap-1.5">
              <Check className="h-4 w-4" aria-hidden="true" />
              {t("Gespeichert")}
            </span>
          )}
        </p>
        {children}
      </div>
    </div>
  );
};

export default SaveRow;
