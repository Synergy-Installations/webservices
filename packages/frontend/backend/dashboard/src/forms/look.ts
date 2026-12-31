/** How an own questionnaire looks. Pure, for the editor and the page itself. */
import { type CompanyColors, darkEnough, readColor } from "../companies/look";
import { isObject } from "../platform/inputs";

/**
 * Only fonts every computer has: a font from somewhere else would tell its
 * provider who opens the questionnaire.
 */
export const FORM_FONTS = {
  system: {
    label: "Wie das Gerät",
    family: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  classic: {
    label: "Klar (Arial)",
    family: "Arial, Helvetica, 'Liberation Sans', sans-serif",
  },
  wide: {
    label: "Breit (Verdana)",
    family: "Verdana, 'DejaVu Sans', Geneva, sans-serif",
  },
  rounded: {
    label: "Rund",
    family:
      "ui-rounded, 'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Quicksand, Nunito, system-ui, sans-serif",
  },
  serif: {
    label: "Mit Serifen (Georgia)",
    family: "Georgia, Cambria, 'Times New Roman', serif",
  },
} as const;
export type FormFont = keyof typeof FORM_FONTS;

export const FORM_CORNERS = {
  none: { label: "Eckig", radius: "0px" },
  small: { label: "Etwas rund", radius: "8px" },
  large: { label: "Rund", radius: "18px" },
} as const;
export type FormCorners = keyof typeof FORM_CORNERS;

export const FORM_BACKGROUNDS = {
  white: { label: "Weiß", color: "#ffffff" },
  grey: { label: "Hellgrau", color: "#f5f6f8" },
  none: { label: "Durchsichtig (zum Einbetten)", color: "transparent" },
} as const;
export type FormBackground = keyof typeof FORM_BACKGROUNDS;

export interface FormLook {
  /** "" = the colour of the company, else the standard. */
  color: string;
  showLogo: boolean;
  font: FormFont;
  corners: FormCorners;
  background: FormBackground;
}

export const STANDARD_FORM_LOOK: FormLook = {
  color: "",
  showLogo: true,
  font: "system",
  corners: "small",
  background: "white",
};

const oneOf = <T extends string>(
  value: unknown,
  list: Readonly<Record<T, unknown>>,
  standard: T
): T =>
  typeof value === "string" && Object.keys(list).includes(value)
    ? (value as T)
    : standard;

export function readFormLook(value: unknown): FormLook {
  const input = isObject(value) ? value : {};
  const color = readColor(input.color);
  return {
    // White text stands on it.
    color: color ? darkEnough("color", color) : "",
    showLogo: input.showLogo !== false,
    font: oneOf(input.font, FORM_FONTS, STANDARD_FORM_LOOK.font),
    corners: oneOf(input.corners, FORM_CORNERS, STANDARD_FORM_LOOK.corners),
    background: oneOf(
      input.background,
      FORM_BACKGROUNDS,
      STANDARD_FORM_LOOK.background
    ),
  };
}

const STANDARD_COLOR = "#0e7490";

/** The colour that counts in the end. */
export const formColor = (
  look: Pick<FormLook, "color">,
  company?: Partial<CompanyColors> | null
): string => look.color || readColor(company?.color) || STANDARD_COLOR;

/** CSS variables for the questionnaire; everything in it is drawn with them. */
export const formVariables = (
  look: FormLook,
  company?: Partial<CompanyColors> | null
): Record<string, string> => ({
  "--form-color": formColor(look, company),
  "--form-radius": FORM_CORNERS[look.corners].radius,
  "--form-font": FORM_FONTS[look.font].family,
  "--form-background": FORM_BACKGROUNDS[look.background].color,
});
