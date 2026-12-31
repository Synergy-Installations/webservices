/**
 * „Mitteilungen“: about what somebody is told, and how. Pure, also for the
 * browser. Standard is what the mails did before there was a bell: every
 * mail there was goes out at once, what is new only stands in the dashboard.
 */
import type { Audience } from "../builder/audiences";
import { asWritten, type Translate } from "../language/translate";
import type { NamedChange } from "../platform/features";
import { isDocumentId, isObject } from "../platform/inputs";
import type { PhoneText } from "../push/notice";

type For = "everyone" | "crew" | "office";

interface OccasionDefinition {
  name: string;
  help?: string;
  /** Who gets to choose. The others are never told about it. */
  for: For;
  mail: MailChoice;
}

export const MAIL_CHOICES = {
  now: "Sofort",
  collected: "Gesammelt",
  off: "Keine E-Mail",
} as const;
export type MailChoice = keyof typeof MAIL_CHOICES;

export const OCCASIONS = {
  message: { name: "Neue Nachricht", for: "everyone", mail: "now" },
  stepAssigned: {
    name: "Sie sind neu bei einem Schritt dabei",
    for: "everyone",
    mail: "now",
  },
  due: {
    name: "Eine Frist ist da",
    help: "Für Schritte und Aufgaben, um die Sie sich kümmern.",
    for: "everyone",
    mail: "now",
  },
  accessRequest: {
    name: "Jemand möchte Zugang zu einer Anfrage",
    for: "everyone",
    mail: "now",
  },
  rule: {
    name: "Mitteilungen aus Regeln",
    help: "Regeln legt ein Administrator fest.",
    for: "crew",
    mail: "now",
  },
  taskAssigned: {
    name: "Eine Aufgabe ist für Sie",
    for: "everyone",
    mail: "off",
  },
  myTurn: {
    name: "Ihr Schritt ist an der Reihe",
    for: "everyone",
    mail: "off",
  },
  file: { name: "Neue Datei", for: "everyone", mail: "off" },
  booking: {
    name: "Montagetermin neu, verschoben oder abgesagt",
    for: "crew",
    mail: "off",
  },
  submitCreated: { name: "Neue Anfrage", for: "office", mail: "off" },
  offerAnswer: {
    name: "Antwort auf ein Angebot",
    help: "Die E-Mail an die Büro-Adresse kommt immer.",
    for: "office",
    mail: "off",
  },
  invoice: {
    name: "Rechnung freigegeben oder bezahlt",
    for: "office",
    mail: "off",
  },
  signature: {
    name: "Unterschrift geleistet",
    for: "office",
    mail: "off",
  },
} as const satisfies Record<string, OccasionDefinition>;

export type Occasion = keyof typeof OCCASIONS;
export const OCCASION_KEYS = Object.keys(OCCASIONS) as Occasion[];
export const isOccasion = (value: unknown): value is Occasion =>
  typeof value === "string" && OCCASION_KEYS.includes(value as Occasion);

/** The app for the phone has its own way to deliver (daily/appChannel.ts). */
export const HAS_APP_CHANNEL: boolean = true;

export interface OccasionChoice {
  /** In the list behind the bell. */
  dashboard: boolean;
  mail: MailChoice;
  /** On the phone, at once; only with `HAS_APP_CHANNEL`. */
  app: boolean;
}

/** Only what is different from the standard. */
export type Choices = Partial<Record<Occasion, Partial<OccasionChoice>>>;

/** What a company sets for its people (Baukasten, „Mitteilungen“). */
export interface NoticeStandards {
  choices: Choices;
}

export const RHYTHMS = {
  daily: "Einmal am Tag",
  weekly: "Einmal in der Woche",
} as const;
export type Rhythm = keyof typeof RHYTHMS;

export interface QuietHours {
  /** Full hours, 0–23. From 20 to 6 goes over midnight. */
  from: number;
  to: number;
  /** Saturday and Sunday are quiet all day. */
  weekend: boolean;
}

/** What a person sets for themselves in one company. */
export interface NoticeSettings extends NoticeStandards {
  rhythm: Rhythm;
  quiet: QuietHours | null;
  /** Anfragen they do not want to hear about. */
  muted: string[];
}

export const STANDARD_NOTICES: NoticeSettings = {
  choices: {},
  rhythm: "daily",
  quiet: null,
  muted: [],
};
export const MAX_MUTED = 500;

function readChoices(value: unknown): Choices {
  if (!isObject(value)) return {};
  const choices: Choices = {};
  for (const key of OCCASION_KEYS) {
    const stored = value[key];
    if (!isObject(stored)) continue;
    const choice: Partial<OccasionChoice> = {};
    if (typeof stored.dashboard === "boolean") {
      choice.dashboard = stored.dashboard;
    }
    if (typeof stored.app === "boolean") choice.app = stored.app;
    if (
      typeof stored.mail === "string" &&
      Object.keys(MAIL_CHOICES).includes(stored.mail)
    ) {
      choice.mail = stored.mail as MailChoice;
    }
    if (Object.keys(choice).length) choices[key] = choice;
  }
  return choices;
}

/** Tolerant: what does not fit is left out. */
export const readNoticeStandards = (value: unknown): NoticeStandards => ({
  choices: readChoices(isObject(value) ? value.choices : null),
});

const isHour = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 23;

export function readNoticeSettings(value: unknown): NoticeSettings {
  const stored = isObject(value) ? value : {};
  const { quiet, muted } = stored;
  return {
    ...readNoticeStandards(stored),
    rhythm: stored.rhythm === "weekly" ? "weekly" : "daily",
    quiet:
      isObject(quiet) && isHour(quiet.from) && isHour(quiet.to)
        ? {
            from: quiet.from,
            to: quiet.to,
            weekend: quiet.weekend === true,
          }
        : null,
    muted: Array.isArray(muted)
      ? Array.from(new Set(muted.filter(isDocumentId))).slice(-MAX_MUTED)
      : [],
  };
}

/** The person first, then the company, then the program. */
export const choiceFor = (
  occasion: Occasion,
  standards: NoticeStandards,
  own?: NoticeStandards
): OccasionChoice => ({
  dashboard: true,
  mail: OCCASIONS[occasion].mail,
  app: true,
  ...standards.choices[occasion],
  ...own?.choices[occasion],
});

/** With one thing chosen; what equals the standard is not kept. */
export function withChoice(
  choices: Choices,
  occasion: Occasion,
  change: Partial<OccasionChoice>,
  standards: NoticeStandards = { choices: {} }
): Choices {
  const standard = choiceFor(occasion, standards);
  const next = Object.fromEntries(
    Object.entries({ ...choices[occasion], ...change }).filter(
      ([key, value]) => standard[key as keyof OccasionChoice] !== value
    )
  );
  const { [occasion]: _before, ...rest } = choices;
  return Object.keys(next).length ? { ...rest, [occasion]: next } : rest;
}

/** What somebody can be told about at all. */
export const occasionsFor = ({ base }: Pick<Audience, "base">): Occasion[] =>
  OCCASION_KEYS.filter((key) => {
    const whom: For = OCCASIONS[key].for;
    if (whom === "everyone") return true;
    if (whom === "crew") return base !== "customer";
    return base === "admin" || base === "office";
  });

export function noticeStandardChanges(
  before: NoticeStandards,
  after: NoticeStandards,
  t: Translate = asWritten
): NamedChange[] {
  const words = (standards: NoticeStandards, key: Occasion): string => {
    const { dashboard, mail } = choiceFor(key, standards);
    return t(
      `${dashboard ? "Glocke" : "Keine Glocke"}, E-Mail: ${MAIL_CHOICES[mail]}`
    );
  };
  return OCCASION_KEYS.flatMap((key) => {
    const [from, to] = [words(before, key), words(after, key)];
    return from === to
      ? []
      : [{ key: OCCASIONS[key].name, before: from, after: to }];
  });
}

/* ---------------------------------------------------------------- when -- */

const HOUR_MS = 60 * 60_000;

const VIENNA = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Vienna",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

export const WEEKDAYS = {
  Mon: "Montag",
  Tue: "Dienstag",
  Wed: "Mittwoch",
  Thu: "Donnerstag",
  Fri: "Freitag",
  Sat: "Samstag",
  Sun: "Sonntag",
} as const;
export type Weekday = keyof typeof WEEKDAYS;

export function viennaHour(at: Date): { hour: number; day: Weekday } {
  const parts = VIENNA.formatToParts(at);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return { hour: Number(part("hour")), day: part("weekday") as Weekday };
}

export function isQuiet(at: Date, quiet: QuietHours | null): boolean {
  if (!quiet) return false;
  const { hour, day } = viennaHour(at);
  if (quiet.weekend && (day === "Sat" || day === "Sun")) return true;
  const { from, to } = quiet;
  // The same hour twice: no quiet hours but maybe the weekend.
  if (from === to) return false;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** The next full hour for which `fits` holds. At most ten days ahead. */
function nextHour(after: Date, fits: (at: Date) => boolean): Date {
  let at = new Date(Math.floor(after.getTime() / HOUR_MS) * HOUR_MS);
  for (let hours = 0; hours < 240; hours++) {
    at = new Date(at.getTime() + HOUR_MS);
    if (fits(at)) return at;
  }
  return at;
}

/** When the company sends what was collected (function „Mitteilungen“). */
export interface DigestTime {
  hour: number;
  day: Weekday;
}

export interface Route {
  dashboard: boolean;
  /** Muted: it stands in the list, but does not count as new. */
  isQuiet: boolean;
  /** A date: together with others, then. */
  mail: "now" | Date | null;
  app: boolean;
}

/** What happens with one notice for one person. */
export function routeNotice(input: {
  choice: OccasionChoice;
  settings: NoticeSettings;
  submitId: string | null;
  digest: DigestTime;
  now: Date;
}): Route {
  const { choice, settings, submitId, digest, now } = input;
  if (submitId && settings.muted.includes(submitId)) {
    return {
      dashboard: choice.dashboard,
      isQuiet: true,
      mail: null,
      app: false,
    };
  }
  const isNight = isQuiet(now, settings.quiet);
  const mail = (): Route["mail"] => {
    if (choice.mail === "off") return null;
    if (choice.mail === "now") {
      return isNight
        ? nextHour(now, (at) => !isQuiet(at, settings.quiet))
        : "now";
    }
    return nextHour(now, (at) => {
      const { hour, day } = viennaHour(at);
      return (
        hour === digest.hour &&
        (settings.rhythm === "daily" || day === digest.day)
      );
    });
  };
  return {
    dashboard: choice.dashboard,
    isQuiet: false,
    mail: mail(),
    app: choice.app && !isNight,
  };
}

/* ---------------------------------------------------------------- list -- */

/** Something somebody is told about. */
export interface NoticeText {
  occasion: Occasion;
  /** One sentence. Names no more than the person sees when they open it. */
  text: string;
  /** „/dashboard/…“, without language. */
  path: string;
  submitId: string | null;
  /** The conversation or step it is about: opening that reads it. */
  about?: string | null;
  /**
   * The same key again: the older one is replaced, so ten messages of one
   * conversation are one entry.
   */
  key: string;
  /** What a locked phone shows, if the occasion does not say it exactly. */
  phone?: PhoneText;
}

export interface NoticeRow extends Pick<
  NoticeText,
  "occasion" | "text" | "path" | "submitId"
> {
  _id: string;
  projectName: string | null;
  at: string;
  isNew: boolean;
  isMuted: boolean;
}

export interface NoticeList {
  rows: NoticeRow[];
  unread: number;
}

export const NOTICE_LIST_LIMIT = 100;
