/**
 * Settings have a name instead of an id, and the Änderungsprotokoll needs an
 * id: each has its own here, for good. A new one takes the next number.
 */
const LAST_TWO = {
  features: "01",
  montage: "02",
  company: "03",
  templates: "04",
  calculation: "21",
  /** Prices of articles without a dealer. */
  loosePrices: "22",
  standards: "31",
  menu: "32",
  customFields: "33",
  roles: "34",
  texts: "35",
  automations: "36",
  starter: "37",
  assistant: "38",
  forms: "39",
  notices: "40",
  availability: "41",
  signIn: "42",
  assistantKeeping: "43",
  processes: "44",
  services: "45",
  look: "46",
  tour: "47",
} as const;

export type SettingName = keyof typeof LAST_TWO;

export const settingId = (name: SettingName): string =>
  LAST_TWO[name].padStart(24, "0");

export const SETTING_NAMES = Object.keys(LAST_TWO) as SettingName[];
