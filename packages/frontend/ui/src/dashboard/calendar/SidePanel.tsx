"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { focusRing } from "../shared/page/classes";

/** A sheet at the right edge; on a phone it takes the whole width. */
export const SidePanel = ({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) => {
  const headingId = useId();
  const close = useRef<HTMLButtonElement>(null);
  const closeNow = useRef(onClose);
  closeNow.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeNow.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`h-full w-full overflow-y-auto bg-white p-4 shadow-xl ${wide ? "max-w-lg" : "max-w-md"}`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2
            id={headingId}
            className="min-w-0 break-words text-lg font-semibold text-gray-900"
          >
            {title}
          </h2>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** „Arbeitstage   3“ */
export const PanelRow = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <div className="flex justify-between gap-3 py-1 text-sm">
    <span className="shrink-0 text-gray-600">{label}</span>
    <span className="min-w-0 break-words text-right font-medium text-gray-900">
      {children}
    </span>
  </div>
);

export default SidePanel;
