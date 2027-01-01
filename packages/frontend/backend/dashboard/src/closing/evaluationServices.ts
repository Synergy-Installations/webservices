/**
 * „Auswertung“ by „Leistung“ — pure: the numbers of one service alone, and
 * all services next to each other. Sizes are only added up within a service:
 * kWp and Stück never come together.
 */
import { FOR_ALL_SERVICES, offerTotals, serviceParts } from "../offers/lines";
import type { OfferContent } from "../offers/offer";
import { formatDay } from "../platform/inputs";
import { formatCents, sumCents } from "../platform/money";
import {
  amountText,
  daysBetween,
  dayWords,
  type EvaluationItem,
  evaluationItem as item,
  type EvaluationRange,
  evaluationRow as row,
  type EvaluationSection,
  isIn,
  median,
  percentOf,
  share,
} from "./evaluationRows";

/** A service of a project, as far as the numbers need it. */
export interface ServiceFact {
  key: string;
  name: string;
  /** Photovoltaik. */
  isPlant: boolean;
  /** „Innengeräte“ and „Stück“; "" = it is not measured. */
  label: string;
  unit: string;
  /** Null: nobody has said it. */
  size: number | null;
}

/** What this file needs of a project. */
interface Project {
  submitId: string;
  title: string;
  createdDay: string;
  closedDay: string | null;
  services?: readonly ServiceFact[];
  offer: {
    releasedDay: string;
    answeredDay: string | null;
    answer: "accepted" | "declined" | null;
    content?: Pick<OfferContent, "lines" | "tax" | "services">;
  } | null;
}

export const isAbout = (
  { services = [] }: Pick<Project, "services">,
  service: string
): boolean => services.some(({ key }) => key === service);

/** Every service some project has, in the order of their number. */
export function servicesOfProjects(
  projects: readonly Pick<Project, "services">[]
): Pick<ServiceFact, "key" | "name">[] {
  const found = new Map<string, { name: string; count: number }>();
  for (const { services = [] } of projects) {
    for (const { key, name } of services) {
      found.set(key, { name, count: (found.get(key)?.count ?? 0) + 1 });
    }
  }
  return Array.from(found, ([key, { name, count }]) => ({ key, name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "de"))
    .map(({ key, name }) => ({ key, name }));
}

/** Which services the offer itself is about; else those of the project. */
function offeredServices({ services = [], offer }: Project): string[] {
  const named = offer?.content?.services?.map(({ key }) => key) ?? [];
  const own = services.map(({ key }) => key);
  const known = named.filter((key) => own.includes(key));
  if (known.length) return known;
  // An offer that names none was calculated by kWp.
  const plant = services.find(({ isPlant }) => isPlant);
  return plant ? [plant.key] : own;
}

const NONE = "none";

/** What of an offer belongs to which service; what belongs to none: „none“. */
export function centsByService(project: Project): Map<string, number> {
  const cents = new Map<string, number>();
  const content = project.offer?.content;
  if (!content) return cents;
  const add = (key: string, value: number) =>
    cents.set(key, (cents.get(key) ?? 0) + value);
  const own = (project.services ?? []).map(({ key }) => key);
  const parts = serviceParts(content.lines, content.services);
  if (parts.length) {
    for (const { key, netCents } of parts) {
      add(own.includes(key) ? key : NONE, netCents);
    }
    return cents;
  }
  const services = offeredServices(project);
  add(
    services.length === 1 ? services[0] : NONE,
    offerTotals(content.lines, content.tax).netCents
  );
  return cents;
}

interface Entry {
  key: string;
  label: string;
  items: EvaluationItem[];
  amount: number | null;
  detail: string;
  measure?: string;
}

const projectsText = (count: number): string =>
  count === 1 ? "1 Projekt" : `${count} Projekte`;

const byAmount = (items: EvaluationItem[]): EvaluationItem[] =>
  [...items].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));

/** „12,5 kWp“ */
const sizeText = (size: number, unit: string): string =>
  amountText(size, "measure", unit);

/** How big the promised work is, each service in its own unit. */
function sizes(
  services: readonly Pick<ServiceFact, "key" | "name">[],
  accepted: readonly Project[]
): EvaluationSection {
  const entries = services.flatMap(({ key, name }): Entry[] => {
    const facts = accepted.flatMap((project) =>
      (project.services ?? [])
        .filter((service) => service.key === key && service.label)
        // What the offer is not about was not promised with it.
        .filter(() => offeredServices(project).includes(key))
        .map((fact) => ({ project, fact }))
    );
    if (!facts.length) return [];
    const { label, unit } = facts[0].fact;
    // Somebody changed the unit meanwhile: those cannot be added.
    const same = facts.filter(({ fact }) => fact.unit === unit);
    const known = same.filter(({ fact }) => fact.size !== null);
    const missing = facts.length - known.length;
    const sum = known.reduce((all, { fact }) => all + (fact.size ?? 0), 0);
    return [
      {
        key,
        label: name,
        amount: known.length ? Math.round(sum * 100) / 100 : null,
        measure: unit,
        detail: `${label}, aus ${known.length === 1 ? "1 Projekt" : `${known.length} Projekten`}${
          missing
            ? `; bei ${missing === 1 ? "einem" : missing} fehlt die Angabe`
            : ""
        }`,
        items: byAmount(
          known.map(({ project, fact }) =>
            item(project, sizeText(fact.size!, unit), fact.size)
          )
        ),
      },
    ];
  });
  return {
    key: "serviceSize",
    title: "Umfang je Leistung",
    counted:
      "Was im Zeitraum zugesagt wurde, jede Leistung in ihrer eigenen Einheit. Verschiedene Einheiten werden nie zusammengezählt, deshalb gibt es hier keine Balken und keine Summe.",
    rows: entries.map(({ measure, ...entry }) =>
      row({ ...entry, unit: "measure", measure, share: 0 })
    ),
  };
}

/**
 * The services next to each other. [] with fewer than two of them: then
 * there is nothing to compare.
 */
export function serviceComparison(
  projects: readonly Project[],
  range: EvaluationRange,
  only?: string
): EvaluationSection[] {
  const services = servicesOfProjects(projects).filter(
    ({ key }) => !only || key === only
  );
  if (!services.length) return [];
  const accepted = projects.filter(
    ({ offer }) =>
      offer?.answer === "accepted" && isIn(offer.answeredDay, range)
  );
  if (only) return [sizes(services, accepted)];
  if (services.length < 2) return [];

  const fresh = projects.filter(({ createdDay }) => isIn(createdDay, range));
  const offered = projects.filter(
    ({ offer }) => !!offer && isIn(offer.releasedDay, range)
  );
  const most = (values: readonly (number | null)[]) =>
    Math.max(0, ...values.map((value) => value ?? 0));

  const counts = services.map(({ key, name }) => {
    const own = fresh.filter((project) => isAbout(project, key));
    return {
      key,
      label: name,
      amount: own.length,
      detail: amountText(percentOf(own.length, fresh.length), "percent"),
      share: share(own.length, fresh.length),
      items: own.map((project) =>
        item(project, `vom ${formatDay(project.createdDay)}`)
      ),
    };
  });

  const money = [...services, { key: NONE, name: FOR_ALL_SERVICES }]
    .map(({ key, name }) => {
      const items = accepted.flatMap((project) => {
        const cents = centsByService(project).get(key);
        return cents === undefined
          ? []
          : [item(project, `${formatCents(cents)} netto`, cents)];
      });
      return {
        key,
        label: name,
        amount: sumCents(items.map(({ amount }) => amount ?? 0)),
        detail: items.length === 1 ? "1 Angebot" : `${items.length} Angebote`,
        items: byAmount(items),
      };
    })
    .filter(({ key, items }) => key !== NONE || items.length);

  const quotas = services.map(({ key, name }) => {
    const own = offered.filter((project) =>
      offeredServices(project).includes(key)
    );
    const won = own.filter(({ offer }) => offer?.answer === "accepted");
    return {
      key,
      label: name,
      amount: percentOf(won.length, own.length),
      detail: `${won.length} von ${own.length}`,
      share: share(won.length, own.length),
      items: won.map((project) =>
        item(project, `vom ${formatDay(project.offer!.releasedDay)}`)
      ),
    };
  });

  const times = services.map(({ key, name }) => {
    const items = projects.flatMap((project) => {
      const { createdDay, closedDay } = project;
      if (!isAbout(project, key) || !closedDay || !isIn(closedDay, range)) {
        return [];
      }
      const days = daysBetween(createdDay, closedDay);
      return days < 0 ? [] : [item(project, dayWords(days), days)];
    });
    return {
      key,
      label: name,
      amount: median(items.map(({ amount }) => amount ?? 0)),
      detail: projectsText(items.length),
      items: byAmount(items),
    };
  });

  return [
    {
      key: "serviceCount",
      title: "Anfragen je Leistung",
      counted:
        "Alle Anfragen, die im Zeitraum eingegangen sind. Eine Anfrage mit mehreren Leistungen zählt bei jeder. Ohne Auswahl zählt sie als Photovoltaik.",
      rows: counts.map((entry) => row({ ...entry, unit: "count" })),
    },
    {
      key: "serviceRevenue",
      title: "Umsatz je Leistung",
      counted:
        "Im Zeitraum zugesagte Angebote, ohne Umsatzsteuer und ohne Zeilen „auf Wunsch“. Enthält ein Angebot mehrere Leistungen, zählt bei jeder nur ihr Teil. Was zu keiner allein gehört, zum Beispiel die Fahrt, steht in einer eigenen Zeile.",
      rows: money.map((entry) =>
        row({
          ...entry,
          unit: "cents",
          share: share(entry.amount, most(money.map(({ amount }) => amount))),
        })
      ),
    },
    {
      key: "serviceQuota",
      title: "Trefferquote je Leistung",
      counted:
        "Angebote, die im Zeitraum freigegeben wurden, und wie viele davon bis heute angenommen sind. Je Anfrage zählt ein Angebot, bei jeder Leistung, die es enthält.",
      rows: quotas.map((entry) => row({ ...entry, unit: "percent" })),
    },
    {
      key: "serviceDuration",
      title: "Dauer je Leistung",
      counted:
        "Kalendertage von der Anfrage bis zum Abschluss, für Projekte, die im Zeitraum abgeschlossen wurden. Das Mittel ist der mittlere Wert. Ein Projekt mit mehreren Leistungen zählt bei jeder.",
      rows: times.map((entry) =>
        row({
          ...entry,
          unit: "days",
          share: share(
            entry.amount ?? 0,
            most(times.map(({ amount }) => amount))
          ),
        })
      ),
    },
    sizes(services, accepted),
  ];
}
