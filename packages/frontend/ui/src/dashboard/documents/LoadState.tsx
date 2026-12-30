import { ClipboardList } from "lucide-react";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";

/** While something loads, or when it did not. */
export const LoadState = ({
  isLoading,
  onRetry,
}: {
  isLoading: boolean;
  onRetry: () => void;
}) =>
  isLoading ? (
    <div role="status" className="animate-pulse">
      <span className="sr-only">Wird geladen…</span>
      <div className="h-40 rounded-xl bg-gray-200" />
    </div>
  ) : (
    <EmptyState
      icon={ClipboardList}
      title="Das konnte nicht geladen werden."
      action={
        <button
          type="button"
          onClick={onRetry}
          className={buttonClasses("secondary")}
        >
          Noch einmal versuchen
        </button>
      }
    />
  );

export default LoadState;
