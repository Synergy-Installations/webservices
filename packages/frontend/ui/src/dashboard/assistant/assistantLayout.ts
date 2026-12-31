/** Where the assistant stands on a page — pure, so it can be tested. */
import type { AssistantPage } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";

/** From here on the overview has room for a column of its own. */
export const COLUMN_FROM_PX = 1536;
/** Below it the window takes the whole page (`sm` in Tailwind). */
export const WINDOW_FROM_PX = 640;
/** From here on an open window stands beside the page, not on top of it. */
export const BESIDE_FROM_PX = 1280;

export type AssistantLayout =
  /** The card on the overview, above the contact. */
  | "card"
  /** Always there, at the right edge of the overview. */
  | "column"
  /** Opened with the button; on a phone the whole page. */
  | "window"
  /** Only the button at the bottom right. */
  | "button";

export function assistantLayout({
  page,
  isOpen,
  isColumnWide,
}: {
  page: AssistantPage;
  isOpen: boolean;
  isColumnWide: boolean;
}): AssistantLayout {
  if (page === "overview" && isColumnWide) return "column";
  if (isOpen) return "window";
  return page === "overview" ? "card" : "button";
}

/** Pages whose own button or field stands at the bottom right. */
const BUSY_BOTTOM: readonly AssistantPage[] = [
  "answers",
  "steps",
  "offer",
  "messages",
  "papers",
  "other",
];

/** The button moves up where it would cover „Senden“ or „Speichern“. */
export const isBottomBusy = (page: AssistantPage): boolean =>
  BUSY_BOTTOM.includes(page);
