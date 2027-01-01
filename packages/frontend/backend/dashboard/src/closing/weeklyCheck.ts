/**
 * „Prüfliste“: what was left lying — pure. The page shows it at any time,
 * once a week it comes by mail (weeklyCheckRun.ts).
 *
 * Every entry has a fingerprint of the facts behind it. „Erledigt“ hides it
 * until the facts change, „ignorieren bis“ until a day.
 */
import type { StoredArticle } from "../material/articleStore";
import {
  ATTENTION,
  Attention,
  Offer,
  offerAttention,
  offerName,
} from "../offers/offer";
import { newestVersions } from "../offers/offerSummary";
import { formatDay, isDayKey, isObject, readText } from "../platform/inputs";
import { daysBetween, dayWords } from "./evaluationRows";
import type { ProjectFacts } from "./projects";
import { asWritten, type Translate } from "../language/translate";

export const CHECK_RULES = {
  noStep: "Ohne Schritt",
  unchanged: "Lange nichts passiert",
  notSent: "Freigegeben, nicht gesendet",
  expires: "Angebot läuft ab",
  price: "Preis alt oder ohne Quelle",
  power: "Leistung fehlt",
  size: "Umfang fehlt",
} as const;
export type CheckRule = keyof typeof CHECK_RULES;

export interface CheckEntry {
  /** „noStep:<id>“ */
  key: string;
  rule: CheckRule;
  /** null: not about one Anfrage. */
  submitId: string | null;
  title: string;
  text: string;
  /** Where to put it right. */
  path: string;
  fingerprint: string;
}

export interface CheckOptions {
  today: string;
  unchangedDays: number;
  priceMaxAgeDays: number;
}

const submitPath = (submitId: string, page = "") =>
  `/dashboard/submits/${submitId}${page}`;

const OFFER_RULES: Record<Attention, CheckRule> = {
  notSent: "notSent",
  expiresSoon: "expires",
  expired: "expires",
  oldPrice: "price",
  missingPrice: "price",
};

const offerText = (what: Attention, offer: Offer): string =>
  what === "expiresSoon" || what === "expired"
    ? `${offerName(offer)}: ${
        what === "expired" ? "war" : "ist"
      } gültig bis ${formatDay(offer.content.validUntil)}, noch keine Antwort`
    : `${offerName(offer)}: ${ATTENTION[what]}`;

function projectEntries(
  project: ProjectFacts,
  { today, unchangedDays, priceMaxAgeDays }: CheckOptions,
  withOffers: boolean
): CheckEntry[] {
  if (project.isDone) return [];
  const { submitId, title } = project;
  const entries: CheckEntry[] = [];
  const add = (
    rule: CheckRule,
    text: string,
    fingerprint: string,
    { page = "", target = submitId } = {}
  ) =>
    entries.push({
      key: `${rule}:${target}`,
      rule,
      submitId,
      title,
      text,
      path: submitPath(submitId, page),
      fingerprint,
    });

  if (!project.step) {
    add("noStep", "Es ist kein aktueller Schritt eingestellt.", "none", {
      page: "/steps",
    });
  }
  const quiet = daysBetween(project.lastChange, today);
  if (quiet >= unchangedDays) {
    add(
      "unchanged",
      `Seit ${dayWords(quiet)}${quiet === 1 ? "" : "n"} hat sich nichts geändert${
        project.step ? ` (${project.step})` : ""
      }.`,
      project.lastChange
    );
  }
  const { services } = project;
  if (!project.kwp && (!services || services.some(({ isPlant }) => isPlant))) {
    add("power", "Die Leistung in kWp ist nicht eingetragen.", "none", {
      page: "/angaben",
    });
  }
  for (const { key, name, isPlant, label, size } of services ?? []) {
    if (isPlant || !label || size) continue;
    add("size", `„${name}“: „${label}“ ist nicht eingetragen.`, "none", {
      page: "/angaben",
      target: `${submitId}:${key}`,
    });
  }
  if (withOffers) {
    for (const offer of newestVersions(project.offers)) {
      const found = offerAttention(offer, {
        today,
        maxAgeDays: priceMaxAgeDays,
      });
      for (const what of found) {
        add(
          OFFER_RULES[what],
          `${offerText(what, offer)}.`,
          `${offer.release.version}|${offer.content.validUntil}|${what}`,
          { page: "/angebot", target: `${offer._id}:${what}` }
        );
      }
    }
  }
  return entries;
}

/** All articles together: a price list grows old at once. */
function articleEntries(
  articles: readonly StoredArticle[],
  { today, priceMaxAgeDays }: CheckOptions
): CheckEntry[] {
  const active = articles.filter((article) => article.active);
  const groups: [string, StoredArticle[], (count: string) => string][] = [
    [
      "old",
      active.filter(
        ({ price }) => price && daysBetween(price.asOf, today) > priceMaxAgeDays
      ),
      (count) => `${count} älter als ${dayWords(priceMaxAgeDays)}`,
    ],
    [
      "unknown",
      active.filter(({ price }) => !price?.source.trim()),
      (count) => `${count} ohne Preis oder ohne Quelle`,
    ],
  ];
  return groups.flatMap(([target, found, words]) =>
    found.length
      ? [
          {
            key: `price:articles:${target}`,
            rule: "price" as const,
            submitId: null,
            title: "Partner & Preise",
            text: `${words(
              found.length === 1
                ? target === "old"
                  ? "Ein Preis ist"
                  : "Ein Artikel ist"
                : target === "old"
                  ? `${found.length} Preise sind`
                  : `${found.length} Artikel sind`
            )}: ${found
              .slice(0, 3)
              .map(({ name }) => `„${name}“`)
              .join(", ")}${found.length > 3 ? " …" : ""}.`,
            path: "/dashboard/partner",
            // Another article in the list: ask again.
            fingerprint: `${found.length}|${found
              .map(({ _id, price }) => `${_id.slice(-6)}${price?.asOf ?? ""}`)
              .sort()
              .join(",")
              .slice(-900)}`,
          },
        ]
      : []
  );
}

export function buildCheck(
  {
    projects,
    articles,
    withOffers,
  }: {
    projects: readonly ProjectFacts[];
    /** Empty for who may not see prices. */
    articles: readonly StoredArticle[];
    withOffers: boolean;
  },
  options: CheckOptions
): CheckEntry[] {
  const order = Object.keys(CHECK_RULES);
  return [
    ...projects.flatMap((project) =>
      projectEntries(project, options, withOffers)
    ),
    ...articleEntries(articles, options),
  ].sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule));
}

/* ------------------------------------------------------------------ */
/* „Erledigt“ and „ignorieren bis“                                      */
/* ------------------------------------------------------------------ */

export interface CheckNote {
  key: string;
  kind: "done" | "ignore";
  fingerprint: string;
  /** Last day it stays hidden, "YYYY-MM-DD"; null for „erledigt“. */
  until: string | null;
}

export type HiddenEntry = CheckEntry & Pick<CheckNote, "kind" | "until">;

export function splitByNotes(
  entries: readonly CheckEntry[],
  notes: readonly CheckNote[],
  today: string
): { open: CheckEntry[]; hidden: HiddenEntry[] } {
  const byKey = new Map(notes.map((note) => [note.key, note]));
  const open: CheckEntry[] = [];
  const hidden: HiddenEntry[] = [];
  for (const entry of entries) {
    const note = byKey.get(entry.key);
    const isHidden =
      !!note &&
      (note.kind === "done"
        ? note.fingerprint === entry.fingerprint
        : !!note.until && note.until >= today);
    if (isHidden) {
      hidden.push({ ...entry, kind: note.kind, until: note.until });
    } else open.push(entry);
  }
  return { open, hidden };
}

const MAX_IGNORE_DAYS = 366;

/** Checks what the page sends; the fingerprint is the one of now. */
export function parseNote(
  body: unknown,
  entries: readonly CheckEntry[],
  today: string
): { value: CheckNote; entry: CheckEntry } | { error: string } {
  const input = isObject(body) ? body : {};
  const entry = entries.find(({ key }) => key === readText(input.key));
  if (!entry) {
    return { error: "Diesen Punkt gibt es nicht mehr. Bitte neu laden." };
  }
  const { key, fingerprint } = entry;
  if (input.kind === "done") {
    return { value: { key, fingerprint, kind: "done", until: null }, entry };
  }
  if (input.kind !== "ignore") {
    return { error: "Bitte „Erledigt“ oder „Ignorieren“ wählen." };
  }
  const { until } = input;
  if (!isDayKey(until) || until < today) {
    return { error: "Bitte ein Datum ab heute wählen." };
  }
  if (daysBetween(today, until) > MAX_IGNORE_DAYS) {
    return { error: "Bitte höchstens ein Jahr wählen." };
  }
  return { value: { key, fingerprint, kind: "ignore", until }, entry };
}

/* ------------------------------------------------------------------ */
/* Once a week                                                          */
/* ------------------------------------------------------------------ */

/** "YYYY-MM-DD" → „0“ (Sonntag) to „6“ */
export const weekdayOf = (day: string): string =>
  String(new Date(`${day}T00:00:00Z`).getUTCDay());

/** „Ohne Schritt: 3“, only what there is. */
export const checkCounts = (
  entries: readonly CheckEntry[],
  t: Translate = asWritten
): string[] =>
  (Object.keys(CHECK_RULES) as CheckRule[]).flatMap((rule) => {
    const count = entries.filter((entry) => entry.rule === rule).length;
    return count ? [`${t(CHECK_RULES[rule])}: ${count}`] : [];
  });
