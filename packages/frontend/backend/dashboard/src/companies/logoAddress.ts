/** Where the logo of a company can be loaded. Pure, also for the browser. */

/** Name of a stored logo: made of its content, so it never changes. */
export const LOGO_NAME = /^[a-f0-9]{16}\.(png|jpg|svg)$/;

export const LOGO_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  svg: "image/svg+xml",
} as const;
/** Larger is no logo; it also becomes part of every PDF. */
export const MAX_LOGO_BYTES = 300_000;
export type LogoExtension = keyof typeof LOGO_TYPES;

/** Path of the logo, null without one. */
export const logoPath = (
  companyId: string,
  logo: string | null | undefined
): string | null =>
  logo && LOGO_NAME.test(logo)
    ? `/at-AT/api/company-logo/${companyId}/${logo}`
    : null;

/** Most mail programs show no SVG: there the name stands instead. */
export const isLogoForMails = (logo: string): boolean =>
  LOGO_NAME.test(logo) && !logo.endsWith(".svg");

/** „HM“ for „Holz Muster GmbH“, where there is no logo. */
export function initialsOf(name: string): string {
  const words = name
    .replace(/[^0-9A-Za-zÀ-ɏ\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join("");
}
