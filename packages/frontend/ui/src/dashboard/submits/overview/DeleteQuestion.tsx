import { useGetSubmitContentsQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { contentsText } from "@com.synergy/frontend-backend-dashboard/submitContents";
import { Loader2 } from "lucide-react";
import { buttonClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/** Asks in the card itself, and says first what goes with the Anfrage. */
export const DeleteQuestion = ({
  submitId,
  heading,
  isDeleting,
  onDelete,
  onCancel,
}: {
  submitId: string;
  heading: string;
  isDeleting: boolean;
  onDelete: () => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const { data, isFetching } = useGetSubmitContentsQuery(submitId);
  const contents = data?.data;
  const parts = contents ? contentsText(contents, t) : "";
  return (
    <div
      role="group"
      aria-label={t(`Anfrage „${heading}“ löschen`)}
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
      className="relative z-10 mt-2 flex flex-col gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-900"
    >
      <p role="status">
        <strong className="font-semibold">{t("Wirklich löschen?")}</strong>{" "}
        {t(
          `${isFetching ? "Es wird nachgesehen, was mit gelöscht wird." : parts ? `Mit gelöscht: ${parts}.` : contents ? "Es ist sonst nichts darin." : "Alles darin wird mit gelöscht."} ${contents?.hasBooking ? "Die Tage der Montage werden wieder frei. " : ""}Das kann man nicht rückgängig machen.`
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          autoFocus
          disabled={isDeleting}
          onClick={onCancel}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
        <button
          type="button"
          disabled={isDeleting || isFetching}
          onClick={onDelete}
          className={buttonClasses("danger")}
        >
          {isDeleting && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Löschen")}
        </button>
      </div>
    </div>
  );
};

export default DeleteQuestion;
