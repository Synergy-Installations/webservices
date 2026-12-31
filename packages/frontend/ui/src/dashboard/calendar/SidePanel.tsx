"use client";

import { ModalWindow } from "../shared/page/ModalDialog";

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
}) => (
  <ModalWindow
    title={title}
    onClose={onClose}
    className={`m-0 ms-auto h-dvh max-h-none w-full ${wide ? "max-w-lg" : "max-w-md"}`}
  >
    {children}
  </ModalWindow>
);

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
