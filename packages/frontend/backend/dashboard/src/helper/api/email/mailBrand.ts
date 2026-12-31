/**
 * Another company than the operator in the mails of the public forms: its
 * name, logo and colour instead of those of the website. Pure.
 */
export interface MailBrand {
  name: string;
  /** Whole address of a PNG or JPG; null: the name stands there. */
  logoUrl: string | null;
  /** "" = the colour of the website. */
  color: string;
  /** „https://holz.synergie.cc/dashboard“ */
  dashboard: string;
}

/** The texts of the website name the operator; here the company stands. */
export const inNameOf = (
  brand: MailBrand | null | undefined,
  text: string
): string =>
  brand ? text.replace(/SYNERGIE|Synergiemontagen/g, brand.name) : text;
