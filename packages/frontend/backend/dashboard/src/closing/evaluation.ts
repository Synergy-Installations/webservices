/**
 * „Auswertung“: how the projects are going — pure. Every number says how it
 * was counted and which Anfragen are behind it.
 */
import type { Offer } from "../offers/offer";
import { offerTotals } from "../offers/lines";
import { formatDay, isDayKey } from "../platform/inputs";
import { formatCents, sumCents } from "../platform/money";
import { isOpenJobMoney, type JobMoney } from "../portal/jobMoney";
import { SUBMIT_SOURCE_LABELS, SubmitSource } from "../submits/submitSources";
import {
  amountText,
  daysBetween,
  dayWords,
  type EvaluationItem,
  evaluationItem as item,
  type EvaluationRange,
  type EvaluationRow,
  evaluationRow as row,
  type EvaluationSection,
  hourWords,
  inDays,
  isIn,
  median,
  percentOf,
  plusDays,
  share,
} from "./evaluationRows";
import { isAbout, serviceComparison } from "./evaluationServices";
import type { ProjectFacts } from "./projects";

export interface TeamDays {
  teamId: string;
  name: string;
  /** Working days without Urlaub and the like. */
  available: number;
  /** Of these, days with a Montage, by Anfrage. */
  booked: { submitId: string; days: number }[];
}

/** An invoice with a number; a Stornorechnung takes its amount back. */
export interface BilledInvoice {
  submitId: string;
  /** „Rechnung 2027-004“ */
  name: string;
  day: string;
  netCents: number;
}

/** Money that came in, with its tax. */
export interface PaidAmount {
  submitId: string;
  day: string;
  cents: number;
}

/** How long an Anfrage was on a step it has left since. */
export interface StepStay {
  submitId: string;
  step: string;
  days: number;
  /** Day it left the step for the last time. */
  leftDay: string;
}

/** Hours on site, of all people together. */
export interface TeamHours {
  submitId: string;
  /** null: nobody can tell which team it was. */
  team: { id: string; name: string } | null;
  day: string;
  hours: number;
}

export const EVALUATION_RANGES = {
  month: "30 Tage",
  quarter: "90 Tage",
  lastMonth: "Letzter Monat",
  year: "Dieses Jahr",
  lastYear: "Letztes Jahr",
  own: "Eigener Zeitraum",
} as const;
export type EvaluationRangeKey = keyof typeof EVALUATION_RANGES;

export function rangeOf(
  key: Exclude<EvaluationRangeKey, "own">,
  today: string
): EvaluationRange {
  const year = Number(today.slice(0, 4));
  switch (key) {
    case "month":
      return { from: plusDays(today, -29), to: today };
    case "quarter":
      return { from: plusDays(today, -89), to: today };
    case "lastMonth": {
      const to = plusDays(`${today.slice(0, 7)}-01`, -1);
      return { from: `${to.slice(0, 7)}-01`, to };
    }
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

type DayOf = (at: Date | string) => string;

interface CountedOffer {
  /** First time any offer of the Anfrage was released. */
  firstDay: string;
  /** Release of the one that counts. */
  releasedDay: string;
  answeredDay: string | null;
  answer: "accepted" | "declined" | null;
  netCents: number;
  content: Offer["content"];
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
    content,
  };
}

type Counted = ProjectFacts & { offer: CountedOffer | null };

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
      return row({
        key: label,
        label,
        amount: group.length,
        unit: "count",
        detail: `im Mittel ${dayWords(
          median(group.map(({ days }) => days)) ?? 0
        )}, am längsten ${dayWords(sorted[0].days)}`,
        share: share(group.length, most),
        items: sorted.map(({ project, days }) =>
          item(project, `seit ${inDays(days)}`)
        ),
      });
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

const fromProjects = (count: number): string =>
  count === 0
    ? "nichts in diesem Zeitraum"
    : count === 1
      ? "aus einem Projekt"
      : `aus ${count} Projekten`;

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
    rows: stages.map(({ key, label, measured, middle }) =>
      row({
        key,
        label,
        amount: middle,
        unit: "days",
        detail: fromProjects(measured.length),
        share: share(middle ?? 0, longest),
        items: measured.map(({ project, days, start, end }) =>
          item(
            project,
            `${dayWords(days)} (${formatDay(start)} bis ${formatDay(end)})`,
            days
          )
        ),
      })
    ),
  };
}

function stepDays(
  stays: readonly StepStay[],
  projects: ReadonlyMap<string, ProjectFacts>,
  range: EvaluationRange
): EvaluationSection {
  const groups = new Map<string, EvaluationItem[]>();
  for (const { submitId, step, days, leftDay } of stays) {
    const project = projects.get(submitId);
    if (!project || !isIn(leftDay, range)) continue;
    const detail = `${dayWords(days)}, bis ${formatDay(leftDay)}`;
    groups.set(step, [
      ...(groups.get(step) ?? []),
      item(project, detail, days),
    ]);
  }
  const rows = Array.from(groups, ([step, items]) => ({
    step,
    items: items.sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)),
    middle: median(items.map(({ amount }) => amount ?? 0)) ?? 0,
  })).sort((a, b) => b.middle - a.middle || a.step.localeCompare(b.step, "de"));
  return {
    key: "stepDays",
    title: "Dauer je Schritt",
    counted:
      "Kalendertage auf einem Schritt, auch wenn es mehrere Male war. Gezählt wird, was den Schritt im Zeitraum verlassen hat. Das Mittel ist der mittlere Wert. Grundlage ist das Protokoll. Der erste Schritt zählt ab dem Eingang.",
    rows: rows.map(({ step, items, middle }) =>
      row({
        key: step,
        label: step,
        amount: middle,
        unit: "days",
        detail: fromProjects(items.length),
        share: share(middle, rows[0].middle),
        items,
      })
    ),
  };
}

type WithOffer = Counted & { offer: CountedOffer };

const offerItem = (project: WithOffer): EvaluationItem =>
  item(
    project,
    `${formatCents(project.offer.netCents)} netto, vom ${formatDay(
      project.offer.releasedDay
    )}`,
    project.offer.netCents
  );

function quota(offered: readonly WithOffer[]): EvaluationSection {
  const part = (
    key: string,
    label: string,
    projects: readonly WithOffer[]
  ): EvaluationRow =>
    row({
      key,
      label,
      amount: percentOf(projects.length, offered.length),
      unit: "percent",
      detail: `${projects.length} von ${offered.length}`,
      share: share(projects.length, offered.length),
      items: projects.map((project) => ({
        ...offerItem(project),
        amount: null,
      })),
    });
  const by = (answer: CountedOffer["answer"]) =>
    offered.filter(({ offer }) => offer.answer === answer);
  return {
    key: "quota",
    title: "Trefferquote",
    counted:
      "Alle Angebote, die im Zeitraum freigegeben wurden, und was bis heute daraus wurde. Je Anfrage zählt ein Angebot: das angenommene, sonst das letzte. Zurückgezogene zählen nicht.",
    rows: offered.length
      ? [
          part("accepted", "Angenommen", by("accepted")),
          part("declined", "Abgelehnt", by("declined")),
          part("open", "Ohne Antwort", by(null)),
        ]
      : [],
  };
}

interface Sum {
  key: string;
  label: string;
  cents: number;
  detail: string;
  items: EvaluationItem[];
}

const offerSum = (
  key: string,
  label: string,
  projects: readonly WithOffer[]
): Sum => ({
  key,
  label,
  cents: sumCents(projects.map(({ offer }) => offer.netCents)),
  detail: projects.length === 1 ? "1 Angebot" : `${projects.length} Angebote`,
  items: [...projects]
    .sort((a, b) => b.offer.netCents - a.offer.netCents)
    .map(offerItem),
});

const invoicesText = (number: number): string =>
  number === 1 ? "1 Rechnung" : `${number} Rechnungen`;
const paymentsText = (number: number): string =>
  number === 1 ? "1 Zahlung" : `${number} Zahlungen`;

/** One entry for each Anfrage, however many invoices or payments it has. */
function moneySum(
  key: string,
  label: string,
  entries: readonly { submitId: string; cents: number; words: string }[],
  projects: ReadonlyMap<string, Pick<ProjectFacts, "submitId" | "title">>,
  /** „3 Rechnungen“ */
  counted: (number: number) => string
): Sum {
  const own = entries.filter(({ submitId }) => projects.has(submitId));
  const bySubmit = new Map<string, typeof own>();
  for (const entry of own) {
    bySubmit.set(entry.submitId, [
      ...(bySubmit.get(entry.submitId) ?? []),
      entry,
    ]);
  }
  return {
    key,
    label,
    cents: sumCents(own.map(({ cents }) => cents)),
    detail: counted(own.length),
    items: Array.from(bySubmit, ([submitId, parts]) => {
      const cents = sumCents(parts.map((part) => part.cents));
      return item(
        projects.get(submitId)!,
        `${formatCents(cents)}: ${parts.map((part) => part.words).join(", ")}`,
        cents
      );
    }).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)),
  };
}

function revenue(
  offered: readonly WithOffer[],
  accepted: readonly WithOffer[],
  invoices: readonly BilledInvoice[] | null,
  payments: readonly PaidAmount[] | null,
  projects: ReadonlyMap<string, ProjectFacts>,
  range: EvaluationRange
): EvaluationSection {
  const sums: Sum[] = [
    offerSum("offered", "Angeboten", offered),
    offerSum("accepted", "Angenommen", accepted),
    ...(invoices
      ? [
          moneySum(
            "billed",
            "Verrechnet",
            invoices
              .filter(({ day }) => isIn(day, range))
              .map(({ submitId, netCents, name }) => ({
                submitId,
                cents: netCents,
                words: name,
              })),
            projects,
            invoicesText
          ),
        ]
      : []),
    ...(payments
      ? [
          moneySum(
            "paid",
            "Bezahlt, mit Steuer",
            payments
              .filter(({ day }) => isIn(day, range))
              .map(({ submitId, cents, day }) => ({
                submitId,
                cents,
                words: formatDay(day),
              })),
            projects,
            paymentsText
          ),
        ]
      : []),
  ];
  return {
    key: "revenue",
    title: "Umsatz",
    counted: [
      "Angeboten: im Zeitraum freigegeben. Angenommen: im Zeitraum zugesagt, auch wenn das Angebot älter ist. Beides ohne Umsatzsteuer und ohne Zeilen „auf Wunsch“.",
      ...(invoices
        ? [
            "Verrechnet: Rechnungen mit Datum im Zeitraum, ohne Umsatzsteuer. Stornorechnungen sind abgezogen. Eine Schlussrechnung zählt ohne das, was vorher verrechnet wurde.",
          ]
        : []),
      ...(payments
        ? ["Bezahlt: eingetragene Zahlungen im Zeitraum, mit Umsatzsteuer."]
        : []),
    ].join(" "),
    rows: sumRows(sums),
  };
}

function sumRows(sums: readonly Sum[]): EvaluationRow[] {
  if (!sums.some(({ items }) => items.length)) return [];
  const most = Math.max(...sums.map(({ cents }) => cents));
  return sums.map(({ key, label, cents, detail, items }) =>
    row({
      key,
      label,
      amount: cents,
      unit: "cents",
      detail,
      share: share(cents, most),
      items,
    })
  );
}

/** Work for other companies: their projects are not in here. */
function jobMoney(
  money: readonly JobMoney[],
  range: EvaluationRange
): EvaluationSection {
  const jobs = new Map(
    money.map(({ jobId, customer, title }) => [
      jobId,
      { submitId: jobId, title: [customer, title].filter(Boolean).join(": ") },
    ])
  );
  const sum = (
    key: string,
    label: string,
    entries: readonly JobMoney[],
    words: (entry: JobMoney) => string,
    cents: (entry: JobMoney) => number = ({ grossCents }) => grossCents
  ): Sum => {
    const all = entries.map((entry) => ({
      submitId: entry.jobId,
      cents: cents(entry),
      words: words(entry),
    }));
    const one = moneySum(key, label, all, jobs, invoicesText);
    return {
      ...one,
      items: one.items.map((entry) => ({ ...entry, href: JOBS_PAGE })),
    };
  };
  return {
    key: "jobs",
    title: "Für andere Firmen",
    counted:
      "Rechnungen für Aufträge anderer Firmen. Sie sind im Umsatz oben nicht dabei. Verrechnet: mit Datum im Zeitraum, ohne Umsatzsteuer, Stornorechnungen sind abgezogen. Bezahlt: im Zeitraum, mit Umsatzsteuer; das trägt die andere Firma ein. Offen: Stand heute, egal welcher Zeitraum, mit Umsatzsteuer.",
    rows: sumRows([
      sum(
        "billed",
        "Verrechnet",
        money.filter(({ issuedOn }) => isIn(issuedOn, range)),
        ({ name }) => name,
        ({ netCents }) => netCents
      ),
      sum(
        "paid",
        "Bezahlt, mit Steuer",
        money.filter(
          ({ state, paidOn }) => state === "paid" && isIn(paidOn, range)
        ),
        ({ name, paidOn }) => `${name} am ${formatDay(paidOn!)}`
      ),
      sum(
        "open",
        "Offen, mit Steuer",
        money.filter(isOpenJobMoney),
        ({ name, dueDay }) => `${name}, zu zahlen bis ${formatDay(dueDay)}`
      ),
    ]),
  };
}

const JOBS_PAGE = "/dashboard/auftraege";

function teamLoad(
  teams: readonly TeamDays[],
  projects: ReadonlyMap<string, ProjectFacts>
): EvaluationSection {
  return {
    key: "teams",
    title: "Auslastung je Team",
    counted:
      "Tage mit einer bestätigten Montage, geteilt durch die Arbeitstage im Zeitraum. Wochenenden, Feiertage und gesperrte Tage wie Urlaub zählen nicht.",
    rows: teams.map(({ teamId, name, available, booked }) => {
      const days = booked.reduce((sum, entry) => sum + entry.days, 0);
      return row({
        key: teamId,
        label: name,
        amount: percentOf(days, available),
        unit: "percent",
        detail: `${days} von ${inDays(available)}`,
        share: share(days, available),
        items: [...booked]
          .sort((a, b) => b.days - a.days)
          .flatMap((entry) => {
            const project = projects.get(entry.submitId);
            return project ? [item(project, dayWords(entry.days))] : [];
          }),
      });
    }),
  };
}

const NO_TEAM = "Ohne Team";

function teamHours(
  entries: readonly TeamHours[],
  projects: ReadonlyMap<string, ProjectFacts>,
  range: EvaluationRange
): EvaluationSection {
  const groups = new Map<
    string,
    { label: string; bySubmit: Map<string, number>; days: Set<string> }
  >();
  for (const { submitId, team, day, hours } of entries) {
    if (!projects.has(submitId) || !isIn(day, range)) continue;
    const key = team?.id ?? "none";
    const group = groups.get(key) ?? {
      label: team?.name ?? NO_TEAM,
      bySubmit: new Map<string, number>(),
      days: new Set<string>(),
    };
    group.bySubmit.set(submitId, (group.bySubmit.get(submitId) ?? 0) + hours);
    group.days.add(day);
    groups.set(key, group);
  }
  const rows = Array.from(groups, ([key, { label, bySubmit, days }]) => ({
    key,
    label,
    days: days.size,
    hours: Array.from(bySubmit.values()).reduce((sum, own) => sum + own, 0),
    items: Array.from(bySubmit, ([submitId, hours]) =>
      item(projects.get(submitId)!, hourWords(hours), hours)
    ).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)),
  })).sort((a, b) => b.hours - a.hours);
  return {
    key: "hours",
    title: "Stunden je Team",
    counted:
      "Eingetragene Arbeitszeiten vor Ort, alle Personen zusammen, ohne Pausen. Es zählt das Team, zu dem gehört, wer sie eingetragen hat. Hat das Büro sie eingetragen, zählt das Team, das an diesem Tag dort eingeplant war.",
    rows: rows.map(({ key, label, days, hours, items }) =>
      row({
        key,
        label,
        amount: hours,
        unit: "hours",
        detail: days === 1 ? "an einem Tag" : `an ${inDays(days)}`,
        share: share(hours, rows[0].hours),
        items,
      })
    ),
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
      return row({
        key,
        label: SUBMIT_SOURCE_LABELS[key],
        amount: own.length,
        unit: "count",
        detail: `${amountText(percentOf(own.length, fresh.length), "percent")}, davon ${accepted} angenommen`,
        share: share(own.length, fresh.length),
        items: own.map((project) =>
          item(project, `vom ${formatDay(project.createdDay)}`)
        ),
      });
    }),
  };
}

export interface EvaluationInput {
  projects: readonly ProjectFacts[];
  teams: readonly TeamDays[];
  stays: readonly StepStay[];
  /** null: the company does not use it, so there is nothing to ask. */
  invoices: readonly BilledInvoice[] | null;
  payments: readonly PaidAmount[] | null;
  /** Billed for jobs of other companies; without any there is no section. */
  jobs?: readonly JobMoney[];
  hours: readonly TeamHours[] | null;
  /** Only projects with this „Leistung“, by its key. */
  service?: string;
  range: EvaluationRange;
  today: string;
  /** Moment → day in Vienna. */
  dayOf: DayOf;
}

/** The same input, as if only these projects were there. */
function onlyService(input: EvaluationInput, service: string): EvaluationInput {
  const projects = input.projects.filter((project) =>
    isAbout(project, service)
  );
  const ids = new Set(projects.map(({ submitId }) => submitId));
  return {
    ...input,
    projects,
    teams: input.teams.map((team) => ({
      ...team,
      booked: team.booked.filter(({ submitId }) => ids.has(submitId)),
    })),
    // Nobody can tell which service the work for other companies was.
    jobs: [],
  };
}

export function evaluate(input: EvaluationInput): EvaluationSection[] {
  const {
    projects: facts,
    teams,
    stays,
    invoices,
    payments,
    jobs = [],
    hours,
    service,
    range,
    today,
    dayOf,
  } = input.service ? onlyService(input, input.service) : input;
  const projects: Counted[] = facts.map((project) => ({
    ...project,
    offer: countedOffer(project.offers, dayOf),
  }));
  // Whatever is not in here belongs to an Anfrage the user may not read.
  const byId = new Map(facts.map((project) => [project.submitId, project]));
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
    revenue(offered, accepted, invoices, payments, byId, range),
    ...(jobs.length ? [jobMoney(jobs, range)] : []),
    quota(offered),
    sources(projects, range),
    durations(projects, range, today),
    stepDays(stays, byId, range),
    teamLoad(teams, byId),
    ...(hours ? [teamHours(hours, byId, range)] : []),
    ...serviceComparison(projects, range, service),
  ];
}
