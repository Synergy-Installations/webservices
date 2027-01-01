import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  Building2,
  CalendarDays,
  Loader2,
  MapPin,
  Tag,
  Trash2,
  Wrench,
} from "lucide-react";
import { useRef, useState } from "react";
import { UnreadBadge } from "../../messages/UnreadBadge";
import { getSubmitFormInputValueByUid } from "../submitFilters";
import { receivedLabel } from "../submitOverview";
import { DeleteQuestion } from "./DeleteQuestion";
import { useT } from "../../shared/language/useT";

/**
 * One Anfrage on the overview: project title (else the customer's name),
 * customer, address and when it came in. The whole card opens the project;
 * the coloured top edge is the colour of its status.
 */
export const SubmitCard = ({
  submit,
  fallbackLabel,
  color,
  services = "",
  unread,
  canDelete,
  isDeleting,
  problem = null,
  onDelete,
}: {
  submit: any;
  /** Number shown for Anfragen without title and name. */
  fallbackLabel: number;
  color: string;
  /** „Photovoltaik, Wärmepumpe“ */
  services?: string;
  /** Messages the user has not read. */
  unread: number;
  canDelete: boolean;
  isDeleting: boolean;
  /** Why it could not be deleted. */
  problem?: string | null;
  onDelete: () => void;
}) => {
  const t = useT();
  const [isAsking, setIsAsking] = useState(false);
  const bin = useRef<HTMLButtonElement>(null);
  const customerName = getSubmitFormInputValueByUid(submit, "submit-form-name");
  const address = getSubmitFormInputValueByUid(
    submit,
    "submit-form-textarea-address"
  );
  const received = receivedLabel(submit);
  const heading =
    submit?.title || customerName || t(`Projekt ${fallbackLabel}`);
  const subtitle = submit?.title ? customerName : "";

  return (
    <article
      className="group relative flex min-h-[8.5rem] flex-col rounded-xl border border-t-4 border-synergy-light-grey bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-within:ring-2 focus-within:ring-synergy-light-blue/30"
      style={{ borderTopColor: color }}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/dashboard/submits/${submit._id}`}
          className="min-w-0 font-semibold text-gray-900 after:absolute after:inset-0 after:rounded-xl focus:outline-none group-hover:text-cyan-700"
        >
          <span className="line-clamp-2 min-w-0 break-words">{heading}</span>
        </Link>
        <UnreadBadge count={unread} className="ml-auto" />
        {canDelete && (
          <button
            ref={bin}
            type="button"
            onClick={() => setIsAsking(true)}
            aria-expanded={isAsking}
            disabled={isDeleting}
            title={t("Anfrage löschen")}
            aria-label={t(`Anfrage „${heading}“ löschen`)}
            className="relative z-10 -mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-200 disabled:cursor-wait"
          >
            {isDeleting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      {isAsking && (
        <DeleteQuestion
          submitId={submit._id}
          heading={heading}
          isDeleting={isDeleting}
          onDelete={onDelete}
          onCancel={() => {
            setIsAsking(false);
            bin.current?.focus();
          }}
        />
      )}
      {problem && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {problem}
        </p>
      )}
      {subtitle && (
        <p className="mt-0.5 truncate text-sm text-gray-600">{subtitle}</p>
      )}
      <div className="mt-auto space-y-1 pt-3 text-xs text-gray-500">
        {submit.company?.name && (
          <p className="flex items-start gap-1.5 font-medium text-gray-700">
            <Building2
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span className="sr-only">{t("Firma:")} </span>
            <span className="line-clamp-2 min-w-0 break-words">
              {submit.company.name}
            </span>
          </p>
        )}
        {address && (
          <p className="flex items-start gap-1.5">
            <MapPin
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span className="line-clamp-2 min-w-0 break-words">{address}</span>
          </p>
        )}
        {services && (
          <p className="flex items-start gap-1.5">
            <Wrench
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span className="sr-only">{t("Leistungen:")} </span>
            <span className="line-clamp-2 min-w-0 break-words">{services}</span>
          </p>
        )}
        {submit.own?.card.map(
          ({ label, text }: { label: string; text: string }) => (
            <p key={label} className="flex items-start gap-1.5">
              <Tag className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="line-clamp-2 min-w-0 break-words">
                {t(label)}: {t(text)}
              </span>
            </p>
          )
        )}
        {received && (
          <p className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t(received)}
          </p>
        )}
      </div>
    </article>
  );
};

export default SubmitCard;
