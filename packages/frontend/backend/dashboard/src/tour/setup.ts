/**
 * What a company sets up for its „Rundgang“: a word of welcome and the
 * chapters nobody gets to see. Pure.
 */
import { asWritten, type Translate } from "../language/translate";
import type { NamedChange } from "../platform/features";
import { isObject } from "../platform/inputs";
import { TOUR_CHAPTERS } from "./chapters";

export interface TourSetup {
  /** "" = the usual one. */
  welcome: string;
  /** Keys of chapters. */
  hidden: string[];
}

export const WELCOME_MAX = 500;

/** Where to find it again is no chapter one can do without. */
export const mayHide = (key: string): boolean => key !== "again";

const welcomeIn = (value: unknown): string =>
  isObject(value) && typeof value.welcome === "string"
    ? value.welcome.replace(/\r\n?/g, "\n").trim()
    : "";

/** Only chapters there are, each once, in our order. */
const hiddenIn = (value: unknown): string[] => {
  const hidden =
    isObject(value) && Array.isArray(value.hidden) ? value.hidden : [];
  return TOUR_CHAPTERS.map(({ key }) => key).filter(
    (key) => mayHide(key) && hidden.includes(key)
  );
};

export const readTourSetup = (stored: unknown): TourSetup => ({
  welcome: welcomeIn(stored).slice(0, WELCOME_MAX),
  hidden: hiddenIn(stored),
});

export function parseTourSetup(
  body: unknown
): { value: TourSetup } | { errors: Record<string, string> } {
  const welcome = welcomeIn(body);
  return welcome.length > WELCOME_MAX
    ? { errors: { welcome: `Bitte höchstens ${WELCOME_MAX} Zeichen.` } }
    : { value: { welcome, hidden: hiddenIn(body) } };
}

export function tourSetupChanges(
  before: TourSetup,
  after: TourSetup,
  t: Translate = asWritten
): NamedChange[] {
  const words = (shown: boolean) => t(shown ? "Zu sehen" : "Ausgeblendet");
  return [
    ...(before.welcome === after.welcome
      ? []
      : [
          {
            key: "Begrüßung im Rundgang",
            before: before.welcome,
            after: after.welcome,
          },
        ]),
    ...TOUR_CHAPTERS.flatMap(({ key, title }) => {
      const [was, is] = [before, after].map(
        ({ hidden }) => !hidden.includes(key)
      );
      return was === is
        ? []
        : [
            {
              key: `${t("Kapitel im Rundgang")}: ${t(title)}`,
              before: words(was),
              after: words(is),
            },
          ];
    }),
  ];
}
