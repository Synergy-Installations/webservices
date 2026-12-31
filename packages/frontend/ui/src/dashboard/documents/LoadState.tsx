import { ClipboardList } from "lucide-react";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { useT } from "../shared/language/useT";

/** While something loads, or when it did not. */
export const LoadState = ({
  isLoading,
  onRetry,
}: {
  isLoading: boolean;
  onRetry: () => void;
}) => {
  const t = useT();
  return isLoading ? (
    <div role="status" className="animate-pulse">
      <span className="sr-only">{t("Wird geladen…")}</span>
      <div className="h-40 rounded-xl bg-gray-200" />
    </div>
  ) : (
    <EmptyState
      icon={ClipboardList}
      title={t("Das konnte nicht geladen werden.")}
      action={
        <button
          type="button"
          onClick={onRetry}
          className={buttonClasses("secondary")}
        >
          {t("Noch einmal versuchen")}
        </button>
      }
    />
  );
};

export default LoadState;
