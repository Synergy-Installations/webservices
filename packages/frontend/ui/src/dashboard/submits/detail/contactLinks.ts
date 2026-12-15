/** Links of the contact card — pure, so they can be tested without React. */

/** How to reach SYNERGIE, as on the website. */
export const SYNERGIE_CONTACT = {
  name: "SYNERGIE",
  phone: "+43 664 244 87 42",
  email: "office@synergie.cc",
} as const;

/** "0676 / 123 45" → "tel:067612345"; null without a usable number. */
export function telHref(phone: string): string | null {
  const number = phone
    .trim()
    // "+43 (0)676 …": the zero is not dialled with the country code.
    .replace(/^(\+|00)(.*?)\(0\)/, "$1$2")
    .replace(/(?!^\+)\D/g, "");
  return number.replace(/\D/g, "").length >= 3 ? `tel:${number}` : null;
}

/** null when it is not an e-mail address. */
export function mailHref(email: string): string | null {
  const address = email.trim();
  return /^[^\s@?&]+@[^\s@?&]+$/.test(address) ? `mailto:${address}` : null;
}

/** An address over several lines as one line. */
export const addressLine = (address: string): string =>
  address
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/,$/, ""))
    .filter(Boolean)
    .join(", ");

export const mapsHref = (address: string): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    addressLine(address)
  )}`;
