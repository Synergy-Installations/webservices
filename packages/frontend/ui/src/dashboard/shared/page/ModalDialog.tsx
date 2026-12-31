"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { focusRing } from "./classes";
import { useT } from "../language/useT";

/**
 * A window over the page. The browser keeps the focus inside and closes it
 * with Escape; afterwards the focus is back where it was. Menus of Headless
 * UI open outside of it, so they do not belong in here.
 */
export const ModalDialog = ({
  onClose,
  closesOutside = false,
  className,
  children,
  ...label
}: {
  onClose: () => void;
  /** Also with a click next to it: only where nothing is typed in. */
  closesOutside?: boolean;
  className: string;
  children: React.ReactNode;
} & ({ "aria-label": string } | { "aria-labelledby": string })) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeNow = useRef(onClose);
  closeNow.current = onClose;

  useEffect(() => {
    const element = dialog.current;
    const before = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => {
      element?.close();
      before?.focus?.();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      {...label}
      // Comes late: by then the window can be open again.
      onClose={() => dialog.current?.open || closeNow.current()}
      onClick={(event) => {
        if (closesOutside && event.target === dialog.current) {
          closeNow.current();
        }
      }}
      className={className}
    >
      {children}
    </dialog>
  );
};

/** With a title and „Schließen“ at the top; in the middle of the page. */
export const ModalWindow = ({
  title,
  onClose,
  className = "m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg rounded-2xl",
  children,
}: {
  title: string;
  onClose: () => void;
  /** Where it is and how large. */
  className?: string;
  children: React.ReactNode;
}) => {
  const t = useT();
  const headingId = useId();
  return (
    <ModalDialog
      aria-labelledby={headingId}
      onClose={onClose}
      className={`overflow-y-auto break-words bg-white p-4 text-gray-900 shadow-xl backdrop:bg-black/30 ${className}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          id={headingId}
          className="min-w-0 break-words text-lg font-semibold text-gray-900"
        >
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Schließen")}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {children}
    </ModalDialog>
  );
};

export default ModalDialog;
