/** How the tools of the dashboard shorten what they give to Claude — pure. */
import { isDayKey, isObject } from "../../platform/inputs";

/**
 * Without empty fields: they cost as much as full ones and say nothing.
 * `false` and 0 stay, they are answers.
 */
export function compact<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(compact).filter((entry) => !isEmpty(entry)) as T;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, entry]) => [key, compact(entry)] as const)
        .filter(([, entry]) => !isEmpty(entry))
    ) as T;
  }
  return value;
}

const isEmpty = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  value === "" ||
  (typeof value === "object" &&
    !(value instanceof Date) &&
    !Object.keys(value).length);

const MOMENT = new Intl.DateTimeFormat("de-AT", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Vienna",
});
const DAY = new Intl.DateTimeFormat("de-AT", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/** „Do., 31.12.2026, 14:05“, in Vienna; null if it is no date. */
export function momentLabel(value: unknown): string | null {
  const date = new Date(value as string);
  return value && !Number.isNaN(date.getTime()) ? MOMENT.format(date) : null;
}

/** „Do., 31.12.2026“ of "2026-12-31": Claude must not work out a weekday. */
export const dayLabel = (day: unknown): string | null =>
  isDayKey(day) ? DAY.format(new Date(`${day}T00:00:00Z`)) : null;

/** „Mo., 01.02.2027 bis Mi., 03.02.2027“ */
export function spanLabel(from: unknown, to: unknown): string | null {
  const [start, end] = [dayLabel(from), dayLabel(to)];
  return !end || start === end ? start : `${start} bis ${end}`;
}

/** Longer texts end with „…“. */
export const shorten = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const BLOCKS = ["paragraph", "heading", "listItem", "blockquote"];

/** The text of a description as the editor stores it (TipTap JSON). */
export function descriptionText(node: unknown): string {
  const read = (part: unknown): string => {
    if (!isObject(part)) return "";
    if (typeof part.text === "string") return part.text;
    if (part.type === "hardBreak") return "\n";
    const inner = Array.isArray(part.content)
      ? part.content.map(read).join("")
      : "";
    return BLOCKS.includes(String(part.type)) ? `${inner}\n` : inner;
  };
  const text = typeof node === "string" ? node : read(node);
  return text.replace(/\n{2,}/g, "\n").trim();
}

/** Addresses of the dashboard, for the links in an answer. */
export const linkTo = {
  submit: (submitId: string, tab = "") =>
    `/dashboard/submits/${submitId}${tab && `/${tab}`}`,
  step: (submitId: string, stepId: string) =>
    linkTo.submit(submitId, `steps/${stepId}/general`),
  stepChat: (submitId: string, stepId: string) =>
    linkTo.submit(submitId, `steps/${stepId}/chat`),
  chat: (submitId: string, chatId: string) =>
    linkTo.submit(submitId, `chats/${chatId}/messages`),
  folder: (submitId: string, vaultId: string) =>
    linkTo.submit(submitId, `vaults/${vaultId}/assets`),
} as const;
