/**
 * „Auswertung“: how the projects are going — pure. Every number says how it
 * was counted and which Anfragen are behind it.
 */
import type { Offer } from "../offers/offer";
import { offerTotals } from "../offers/lines";
import { formatDay, isDayKey } from "../platform/inputs";
import { formatCents, sumCents } from "../platform/money";
import { SUBMIT_SOURCE_LABELS, SubmitSource } from "../submits/submitSources";
import type { ProjectFacts } from "./projects";

export interface EvaluationRange {
  /** Both included, "YYYY-MM-DD". */
  from: string;
  to: string;
}

/** An Anfrage behind a number. */
export interface EvaluationItem {
  submitId: string;
  title: string;
  detail: string;
}

export interface EvaluationRow {
  key: string;
  label: string;
  value: string;
  detail: string;
  /** Length of the bar, 0–1. */
  share: number;
  items: EvaluationItem[];
}

export interface EvaluationSection {
  key: "steps" | "duration" | "quota" | "revenue" | "teams" | "sources";
  title: string;
  /** „So gezählt“ */
  counted: string;
  rows: EvaluationRow[];
}

export interface TeamDays {
  teamId: string;
  name: string;
  /** Working days without Urlaub and the like. */
  available: number;
  /** Of these, days with a Montage, by Anfrage. */
  booked: { submitId: string; days: number }[];
}

export const EVALUATION_RANGES = {
  month: "30 Tage",
  quarter: "90 Tage",
  year: "Dieses Jahr",
  lastYear: "Letztes Jahr",
  own: "Eigener Zeitraum",
} as const;
export type EvaluationRangeKey = keyof typeof EVALUATION_RANGES;

const DAY_MS = 86_400_000;
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const minusDays = (day: string, days: number): string =>
  new Date(Date.parse(day) - days * DAY_MS).toISOString().slice(0, 10);

export function rangeOf(
  key: Exclude<EvaluationRangeKey, "own">,
  today: string
): EvaluationRange {
  const year = Number(today.slice(0, 4));
  switch (key) {
    case "month":
      return { from: minusDays(today, 29), to: today };
    case "quarter":
      return { from: minusDays(today, 89), to: today };
    case "year":
      return { from: `${year}-01-01`, to: today };
    case "lastYear":
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

/** More would take long to count, and says little. */
const MAX_DAYS = 3 * 366;

export function parseRange(
  from: unknown,
  to: unknown
): { value: EvaluationRange } | { error: string } {
  if (!isDayKey(from) || !isDayKey(to)) {
    return { error: "Bitte Beginn und Ende wählen." };
  }
  if (to < from) return { error: "Das Ende liegt vor dem Beginn." };
  if (daysBetween(from, to) > MAX_DAYS) {
    return { error: "Bitte höchstens drei Jahre wählen." };
  }
  return { value: { from, to } };
}

const isIn = (day: string | null, { from, to }: EvaluationRange): boolean =>
  !!day && day >= from && day <= to;

export const median = (values: readonly number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const number = (value: number): string =>
  value.toLocaleString("de-AT", { maximumFractionDigits: 1 });
export const dayWords = (days: number): string =>
  days === 1 ? "1 Tag" : `${number(days)} Tage`;
const inDays = (days: number): string =>
  days === 1 ? "1 Tag" : `${number(days)} Tagen`;
const percent = (part: number, whole: number): string =>
  whole ? `${Math.round((part / whole) * 100)} %` : "–";
const share = (part: number, whole: number): number =>
  whole > 0 ? Math.min(Math.max(part / whole, 0), 1) : 0;

type DayOf = (at: Date | string) => string;

interface CountedOffer {
  /** First time any offer of the Anfrage was released. */
  firstDay: string;
  /** Release of the one that counts. */
  releasedDay: string;
  answeredDay: string | null;
  answer: "accepted" | "declined" | null;
  netCents: number;
}

/**
 * One offer per Anfrage counts: the accepted one, else the last released.
 * Otherwise three versions would be three times the money.
 */
export function countedOffer(
  offers: readonly Offer[],
  dayOf: DayOf
): CountedOffer | null {
  const released = offers
    .filter(({ release }) => release.released && release.state !== "withdrawn")
    .map((offer) => ({
      offer,
      at: new Date(offer.release.released!.at).getTime(),
    }))
    .sort((a, b) => b.at - a.at);
  if (!released.length) return null;
  const { offer, at } =
    released.find((entry) => entry.offer.answer?.accepted) ?? released[0];
  const { answer, content } = offer;
  return {
    firstDay: dayOf(new Date(released[released.length - 1].at)),
    releasedDay: dayOf(new Date(at)),
    answeredDay: answer ? dayOf(answer.at) : null,
    answer: answer ? (answer.accepted ? "accepted" : "declined") : null,
    netCents: offerTotals(content.lines, content.tax).netCents,
  };
}

type Counted = ProjectFacts & { offer: CountedOffer | null };

const item = (project: ProjectFacts, detail: string): EvaluationItem => ({
  submitId: project.submitId,
  title: project.title,
  detail,
});

const NO_STEP = "Noch ohne Schritt";

function openSteps(
  projects: readonly Counted[],
  today: string
): EvaluationSection {
  const groups = new Map<string, { project: Counted; days: number }[]>();
  for (const project of projects) {
    if (project.isDone) continue;
    const key = project.step ?? NO_STEP;
    groups.set(key, [
      ...(groups.get(key) ?? []),
      {
        project,
        days: Math.max(
          daysBetween(project.stepSince ?? project.createdDay, today),
          0
        ),
      },
    ]);
  }
  const entries = Array.from(groups).sort(
    ([a, one], [b, two]) => two.length - one.length || a.localeCompare(b, "de")
  );
  const most = entries[0]?.[1].length ?? 0;
  return {
    key: "steps",
    title: "Offene Anfragen je Schritt",
    counted:
      "Stand heute, egal welcher Zeitraum. Offen ist, was nicht abgeschlossen ist. Die Tage zählen, seit die Anfrage auf diesem Schritt steht. Steht dazu nichts im Protokoll, zählen sie ab dem Eingang.",
    rows: entries.map(([label, group]) => {
      const sorted = [...group].sort((a, b) => b.days - a.days);
      return {
        key: label,
        label,
        value: String(group.length),
        detail: `im Mittel ${dayWords(
          median(group.map(({ days }) => days)) ?? 0
        )}, am längsten ${dayWords(sorted[0].days)}`,
        share: share(group.length, most),
        items: sorted.map(({ project, days }) =>
          item(project, `seit ${inDays(days)}`)
        ),
      };
    }),
  };
}

const STAGES: {
  key: string;
  label: string;
  days: (
    project: Counted,
    montageDay: string | null
  ) => [string | null | undefined, string | null | undefined];
}[] = [
  {
    key: "offer",
    label: "Anfrage bis Angebot",
    days: ({ createdDay, offer }) => [createdDay, offer?.firstDay],
  },
  {
    key: "montage",
    label: "Angebot bis Montage",
    days: ({ offer }, montageDay) => [offer?.firstDay, montageDay],
  },
  {
    key: "closing",
    label: "Montage bis Abschluss",
    days: ({ closedDay }, montageDay) => [montageDay, closedDay],
  },
  {
    key: "all",
    label: "Anfrage bis Abschluss",
    days: ({ createdDay, closedDay }) => [createdDay, closedDay],
  },
];

function durations(
  projects: readonly Counted[],
  range: EvaluationRange,
  today: string
): EvaluationSection {
  const stages = STAGES.map((stage) => {
    const measured = projects.flatMap((project) => {
      // A planned Montage that has not been yet does not count.
      const montageDay =
        project.montageDay && project.montageDay <= today
          ? project.montageDay
          : null;
      const [start, end] = stage.days(project, montageDay);
      return start && end && end >= start && isIn(end, range)
        ? [{ project, days: daysBetween(start, end), start, end }]
        : [];
    });
    return {
      ...stage,
      measured: measured.sort((a, b) => b.days - a.days),
      middle: median(measured.map(({ days }) => days)),
    };
  });
  const longest = Math.max(...stages.map(({ middle }) => middle ?? 0), 0);
  return {
    key: "duration",
    title: "Wie lange es dauert",
    counted:
      "Kalendertage. Gezählt wird, was im Zeitraum fertig wurde. Das Mittel ist der mittlere Wert: die Hälfte war schneller, die Hälfte langsamer. Als Angebot zählt das erste freigegebene, als Montage der letzte geplante Montagetag.",
    rows: stages.map(({ key, label, measured, middle }) => ({
      key,
      label,
      value: middle === null ? "–" : dayWords(middle),
      detail:
        measured.length === 0
          ? "nichts in diesem Zeitraum"
          : measured.length === 1
            ? "aus einem Projekt"
            : `aus ${measured.length} Projekten`,
      share: share(middle ?? 0, longest),
      items: measured.map(({ project, days, start, end }) =>
        item(
          project,
          `${dayWords(days)} (${formatDay(start)} bis ${formatDay(end)})`
        )
      ),
    })),
  };
}

type WithOffer = Counted & { offer: CountedOffer };

const offerItem = (project: WithOffer): EvaluationItem =>
  item(
    project,
    `${formatCents(project.offer.netCents)} netto, vom ${formatDay(
      project.offer.releasedDay
    )}`
  );

function quota(offered: readonly WithOffer[]): EvaluationSection {
  const row = (
    key: string,
    label: string,
    projects: readonly WithOffer[]
  ): EvaluationRow => ({
    key,
    label,
    value: percent(projects.length, offered.length),
    detail: `${projects.length} von ${offered.length}`,
    share: share(projects.length, offered.length),
    items: projects.map(offerItem),
  });
  const by = (answer: CountedOffer["answer"]) =>
    offered.filter(({ offer }) => offer.answer === answer);
  return {
    key: "quota",
    title: "Angebotsquote",
    counted:
      "Alle Angebote, die im Zeitraum freigegeben wurden, und was bis heute daraus wurde. Je Anfrage zählt ein Angebot: das angenommene, sonst das letzte. Zurückgezogene zählen nicht.",
    rows: offered.length
      ? [
          row("accepted", "Angenommen", by("accepted")),
          row("declined", "Abgelehnt", by("declined")),
          row("open", "Ohne Antwort", by(null)),
        ]
      : [],
  };
}

function revenue(
  offered: readonly WithOffer[],
  accepted: readonly WithOffer[]
): EvaluationSection {
  const sum = (projects: readonly WithOffer[]) =>
    sumCents(projects.map(({ offer }) => offer.netCents));
  const offeredCents = sum(offered);
  const acceptedCents = sum(accepted);
  const most = Math.max(offeredCents, acceptedCents);
  const row = (
    key: string,
    label: string,
    cents: number,
    projects: readonly WithOffer[]
  ): EvaluationRow => ({
    key,
    label,
    value: formatCents(cents),
    detail: projects.length === 1 ? "1 Angebot" : `${projects.length} Angebote`,
    share: share(cents, most),
    items: [...projects]
      .sort((a, b) => b.offer.netCents - a.offer.netCents)
      .map(offerItem),
  });
  return {
    key: "revenue",
    title: "Umsatz netto",
    counted:
      "Angeboten: im Zeitraum freigegeben. Angenommen: im Zeitraum zugesagt, auch wenn das Angebot älter ist. Ohne Umsatzsteuer und ohne Zeilen „auf Wunsch“. Noch nicht verrechnet und nicht bezahlt.",
    rows:
      offered.length || accepted.length
        ? [
            row("offered", "Angeboten", offeredCents, offered),
            row("accepted", "Angenommen", acceptedCents, accepted),
          ]
        : [],
  };
}

function teamLoad(
  teams: readonly TeamDays[],
  projects: readonly ProjectFacts[]
): EvaluationSection {
  const byId = new Map(projects.map((entry) => [entry.submitId, entry]));
  return {
    key: "teams",
    title: "Auslastung je Team",
    counted:
      "Tage mit einer bestätigten Montage, geteilt durch die Arbeitstage im Zeitraum. Wochenenden, Feiertage und gesperrte Tage wie Urlaub zählen nicht.",
    rows: teams.map(({ teamId, name, available, booked }) => {
      const days = booked.reduce((sum, entry) => sum + entry.days, 0);
      return {
        key: teamId,
        label: name,
        value: percent(days, available),
        detail: `${days} von ${inDays(available)}`,
        share: share(days, available),
        items: [...booked]
          .sort((a, b) => b.days - a.days)
          .flatMap((entry) => {
            const project = byId.get(entry.submitId);
            return project ? [item(project, dayWords(entry.days))] : [];
          }),
      };
    }),
  };
}

function sources(
  projects: readonly Counted[],
  range: EvaluationRange
): EvaluationSection {
  const fresh = projects.filter(({ createdDay }) => isIn(createdDay, range));
  const groups = (Object.keys(SUBMIT_SOURCE_LABELS) as SubmitSource[])
    .map((key) => ({
      key,
      own: fresh.filter(({ source }) => source === key),
    }))
    .filter(({ own }) => own.length)
    .sort((a, b) => b.own.length - a.own.length);
  return {
    key: "sources",
    title: "Woher die Anfragen kommen",
    counted:
      "Alle Anfragen, die im Zeitraum eingegangen sind. „Angenommen“ heißt: Daraus wurde bis heute ein angenommenes Angebot.",
    rows: groups.map(({ key, own }) => {
      const accepted = own.filter(
        ({ offer }) => offer?.answer === "accepted"
      ).length;
      return {
        key,
        label: SUBMIT_SOURCE_LABELS[key],
        value: String(own.length),
        detail: `${percent(own.length, fresh.length)}, davon ${accepted} angenommen`,
        share: share(own.length, fresh.length),
        items: own.map((project) =>
          item(project, `vom ${formatDay(project.createdDay)}`)
        ),
      };
    }),
  };
}

export function evaluate({
  projects: facts,
  teams,
  range,
  today,
  dayOf,
}: {
  projects: readonly ProjectFacts[];
  teams: readonly TeamDays[];
  range: EvaluationRange;
  today: string;
  /** Moment → day in Vienna. */
  dayOf: DayOf;
}): EvaluationSection[] {
  const projects: Counted[] = facts.map((project) => ({
    ...project,
    offer: countedOffer(project.offers, dayOf),
  }));
  const withOffer = projects.filter(
    (project): project is WithOffer => project.offer !== null
  );
  const offered = withOffer.filter(({ offer }) =>
    isIn(offer.releasedDay, range)
  );
  const accepted = withOffer.filter(
    ({ offer }) => offer.answer === "accepted" && isIn(offer.answeredDay, range)
  );
  return [
    openSteps(projects, today),
    durations(projects, range, today),
    quota(offered),
    revenue(offered, accepted),
    teamLoad(teams, facts),
    sources(projects, range),
  ];
}
