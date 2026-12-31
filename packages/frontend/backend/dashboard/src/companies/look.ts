/**
 * The colours of a company: what can be chosen, whether it is readable, and
 * how the dashboard gets it. Pure, also for the browser.
 *
 * Without a choice nothing is set and everything looks as it always did: the
 * standards here are the ones of tailwind.config.ts.
 */
import { isObject, readText } from "../platform/inputs";

export interface CompanyColors {
  /** Buttons and links; "" = standard. */
  color: string;
  /** Lines and areas; "" = standard. */
  accentColor: string;
}

/** What a company looks like; every field may be empty. */
export interface CompanyLook extends CompanyColors {
  /** File name of the logo, see logoAddress.ts; "" = none. */
  logo: string;
}

export const NO_LOOK: CompanyLook = { logo: "", color: "", accentColor: "" };

export const COLOR_FIELDS = {
  color: {
    label: "Hauptfarbe",
    help: "Für Knöpfe und Links.",
    standard: "#0e7490",
    /** Contrast to white, by WCAG: white text stands on it. */
    contrast: 4.5,
    tooLight: "Auf dieser Farbe ist weiße Schrift schlecht zu lesen.",
  },
  accentColor: {
    label: "Akzentfarbe",
    help: "Für Linien und Flächen.",
    standard: "#23b9d6",
    /** For what is no text. The standard is a little lighter than that. */
    contrast: 2.2,
    tooLight: "Diese Farbe ist auf weißem Grund kaum zu sehen.",
  },
} as const satisfies Record<
  keyof CompanyColors,
  {
    label: string;
    help: string;
    standard: string;
    contrast: number;
    tooLight: string;
  }
>;
export type ColorField = keyof typeof COLOR_FIELDS;
const FIELDS = Object.keys(COLOR_FIELDS) as ColorField[];

type Rgb = readonly [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

const toRgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const toHex = (rgb: Rgb): string =>
  `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

/** `share` of `other` in it, 0 to 1. */
const mix = (color: Rgb, other: Rgb, share: number): Rgb => [
  color[0] + (other[0] - color[0]) * share,
  color[1] + (other[1] - color[1]) * share,
  color[2] + (other[2] - color[2]) * share,
];

/** „#1A2B3C“, „1a2b3c“ or „#abc“ → "#1a2b3c"; null if it is no colour. */
export function readColor(value: unknown): string | null {
  const text = readText(value).toLowerCase().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/.test(text)) return `#${text}`;
  return /^[0-9a-f]{3}$/.test(text)
    ? `#${text.replace(/./g, (digit) => digit + digit)}`
    : null;
}

/** Brightness by WCAG 2, 0 (black) to 1 (white). */
const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast of a colour to white, 1 (none) to 21. */
export const contrastToWhite = (hex: string): number =>
  1.05 / (luminance(toRgb(hex)) + 0.05);

/** The same colour, just dark enough for its field. */
export function darkEnough(field: ColorField, hex: string): string {
  const { contrast } = COLOR_FIELDS[field];
  let shade = hex;
  for (let share = 0.02; contrastToWhite(shade) < contrast; share += 0.02) {
    shade = toHex(mix(toRgb(hex), BLACK, share));
  }
  return shade;
}

export interface ColorProblem {
  message: string;
  /** A colour like it that works, to take over with one click. */
  suggestion?: string;
}

/** Null if the colour can be used; empty always can. */
export function colorProblem(
  field: ColorField,
  value: unknown
): ColorProblem | null {
  if (!readText(value)) return null;
  const color = readColor(value);
  if (!color) return { message: "Bitte eine Farbe wie #1a5f7a eintragen." };
  const { contrast, tooLight } = COLOR_FIELDS[field];
  return contrastToWhite(color) < contrast
    ? { message: tooLight, suggestion: darkEnough(field, color) }
    : null;
}

/** The checked colours, or a German sentence for each that does not work. */
export function parseColors(
  body: unknown
): { value: CompanyColors } | { errors: Partial<Record<ColorField, string>> } {
  const input = isObject(body) ? body : {};
  const value: CompanyColors = { color: "", accentColor: "" };
  const errors: Partial<Record<ColorField, string>> = {};
  for (const field of FIELDS) {
    const problem = colorProblem(field, input[field]);
    if (problem) errors[field] = problem.message;
    else value[field] = readColor(input[field]) ?? "";
  }
  return Object.keys(errors).length ? { errors } : { value };
}

/** Before and after for the Änderungsprotokoll. */
export const colorChanges = (before: CompanyColors, after: CompanyColors) =>
  FIELDS.map((field) => ({
    key: COLOR_FIELDS[field].label,
    before: before[field] || null,
    after: after[field] || null,
  }));

/**
 * Shades of the main colour, as tailwind.config.ts knows them: how much
 * white or black goes into it. 700 is the colour itself.
 */
const SHADES = {
  50: [WHITE, 0.93],
  100: [WHITE, 0.85],
  700: [BLACK, 0],
  800: [BLACK, 0.18],
  900: [BLACK, 0.34],
  950: [BLACK, 0.55],
} as const;

/** „14 116 144“, the way the classes want it. */
const channels = (rgb: Rgb): string => rgb.map(Math.round).join(" ");

/** The names of all variables, to take them away again. */
export const LOOK_VARIABLES: readonly string[] = [
  ...Object.keys(SHADES).map((shade) => `--brand-${shade}`),
  "--brand-accent",
];

/**
 * CSS variables that turn the dashboard into the colours of the company.
 * Empty without a choice.
 */
export function lookVariables(
  look: Partial<CompanyColors> | null | undefined
): Record<string, string> {
  const variables: Record<string, string> = {};
  const color = readColor(look?.color);
  if (color) {
    for (const [shade, [other, share]] of Object.entries(SHADES)) {
      variables[`--brand-${shade}`] = channels(mix(toRgb(color), other, share));
    }
  }
  const accent = readColor(look?.accentColor);
  if (accent) variables["--brand-accent"] = channels(toRgb(accent));
  return variables;
}
