/**
 * Looks shared by the pages of the dashboard: buttons, links, focus.
 *
 * The brand blue (synergy-light-blue) is too light for white text or for
 * text on white. It is used for lines and areas; buttons and links take the
 * darker cyan of the same hue, which is readable (contrast above 4.5).
 *
 * A .tsx file although it has no JSX: Tailwind reads the classes of this
 * package only from .tsx files.
 */

/** Visible focus for keyboard users. */
export const focusRing =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700 focus-visible:ring-offset-2";

const BUTTON_BASE = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

const BUTTON_VARIANTS = {
  /** The one thing to do on a page; at most one per page. */
  primary: "bg-cyan-700 text-white hover:bg-cyan-800",
  secondary:
    "border border-gray-300 bg-white text-gray-800 hover:border-gray-400 hover:bg-gray-50",
  /** Rare actions: no border until the pointer is on it. */
  quiet: "text-gray-700 hover:bg-gray-100",
  /**
   * The same at the start of a line, below text: its words begin where the
   * text above begins, not its invisible edge.
   */
  flush: "-ml-4 text-gray-700 hover:bg-gray-100",
  /** Deleting and cancelling. */
  danger: "border border-red-300 bg-white text-red-700 hover:bg-red-50",
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;

/** Classes of a button, for `<button>` and `<Link>` alike. */
export const buttonClasses = (
  variant: ButtonVariant = "secondary",
  extra = ""
): string => `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${extra}`.trim();

/** A link in the text of a page. */
export const linkClasses = `rounded font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-900 ${focusRing}`;

/** Text field; give it a label. */
export const inputClasses =
  "min-h-[44px] w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-base text-gray-900 focus:border-cyan-700 focus:outline-none focus:ring-2 focus:ring-cyan-700/30";
