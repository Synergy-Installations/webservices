"use client";

import { X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/**
 * A card of the „Rundgang“ at the edge of the page: below on a phone, at the
 * left on a wide screen, where nothing of the assistant is. Somebody typing
 * on a phone needs the room.
 */
export const TourCard = ({
  title,
  above,
  isUp = false,
  closeLabel,
  onClose,
  children,
}: {
  title: string;
  /** Small, over the title: „Zurechtfinden, Schritt 2 von 4“ */
  above?: string;
  /** At the top, because below is what it is about. */
  isUp?: boolean;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) => {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      onKeyDown={({ key }) => {
        if (key === "Escape") onClose();
      }}
      className={`fixed inset-x-2 z-[56] max-h-[60dvh] overflow-y-auto break-words rounded-2xl border border-gray-200 border-t-4 border-t-synergy-light-blue bg-white p-4 text-gray-900 shadow-xl sm:inset-x-auto sm:left-4 sm:w-96 [body:has(:is(input:not([type=checkbox]),textarea):focus)_&]:max-sm:hidden ${
        isUp
          ? "top-[calc(4rem+var(--notice-height,0px))]"
          : "bottom-[calc(0.5rem+env(safe-area-inset-bottom))] sm:bottom-4 [body:has([data-bottom-notice])_&]:bottom-28"
      }`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {above && <p className="text-sm text-gray-600">{above}</p>}
          <h2 id={headingId} className="text-base font-semibold">
            {title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          title={closeLabel}
          className={`-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {children}
    </section>
  );
};

/** Read out when it changes: whoever does not see the card hears it. */
export const Spoken = ({ children }: { children: ReactNode }) => {
  const t = useT();
  return (
    <p role="status" className="sr-only">
      {t("Rundgang")}: {children}
    </p>
  );
};

export default TourCard;
