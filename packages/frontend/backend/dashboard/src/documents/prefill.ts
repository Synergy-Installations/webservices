/**
 * What the project already knows, as text for the fields of a paper — pure.
 * What is not known stays empty; numbers a customer estimated say so.
 */
import type { ListedMaterial } from "../material/materialListStore";
import { UNITS } from "../material/groups";
import { installedQuantity, whereItIs } from "../material/materialStatus";
import { extraHours, ExtraService } from "../orders/extraServices";
import {
  hoursLabel,
  personHours,
  roundHours,
  WorkTimeInput,
} from "../orders/workTime";
import { formatDay } from "../platform/inputs";
import {
  COMPONENT_OPTIONS,
  HANDOVER_OPTIONS,
  joinGerman,
  SubmitScope,
  workOf,
} from "../templates/scope";
import { PaperKind, paperFields } from "./paperKinds";

export interface RoofFact {
  /** „20 Module × 440 Wp, Süden, 30° …“ */
  text: string;
  tilt: number;
  covering: string;
  /** null: only the size of the roof is known. */
  modules: { count: number; wp: number } | null;
}

export interface ProjectFacts {
  title: string;
  customerName: string;
  phone: string;
  address: string;
  company: { name: string; phone: string };
  appointment: { from: string; to: string } | null;
  teams: { name: string; labels: string[] }[];
  /** 0: not known. */
  kwp: number;
  roofs: RoofFact[];
  scope: SubmitScope;
  material: ListedMaterial[];
  tasks: { title: string; done: boolean }[];
  services: ExtraService[];
  times: WorkTimeInput[];
}

const FROM_CUSTOMER = " (laut Anfrage, bitte prüfen)";

const number = (value: number): string =>
  value.toLocaleString("de-AT", { maximumFractionDigits: 2 });

const amount = (quantity: number, unit: ListedMaterial["unit"]): string =>
  unit === "flat" ? "" : `${number(quantity)} ${UNITS[unit]} `;

const unique = (values: string[]): string[] =>
  Array.from(new Set(values.filter(Boolean)));

const lines = (values: readonly (string | false | null | undefined)[]) =>
  values.filter(Boolean).join("\n");

/** „12.03.2027 bis 14.03.2027“ */
function periodText(period: ProjectFacts["appointment"]): string {
  if (!period) return "";
  return period.from === period.to
    ? formatDay(period.from)
    : `${formatDay(period.from)} bis ${formatDay(period.to)}`;
}

/** „Montage von Paneele, Kabelweg und Wechselrichter“ in plain words. */
function workText(scope: SubmitScope): string {
  const work = workOf(scope);
  const parts = [
    work.panels && "Paneele",
    work.cables && "Kabelweg",
    work.surgeProtection && "Überspannungsschutz",
    ...work.devices,
    work.complete && "AC-Installation",
  ].filter((part): part is string => !!part);
  return parts.length ? `Montage: ${joinGerman(parts)}.` : "";
}

const serviceText = (service: ExtraService): string => {
  const hours = extraHours(service);
  return [
    `${formatDay(service.day)}: ${service.what.replace(/\s*\n\s*/g, ", ")}`,
    hours > 0 && hoursLabel(hours),
    service.material &&
      `Material: ${service.material.replace(/\s*\n\s*/g, ", ")}`,
  ]
    .filter(Boolean)
    .join(" · ");
};

/** Hours of each day; the extra work stands on its own. */
function hoursText(times: readonly WorkTimeInput[]): string {
  const days = unique(times.map((time) => time.day)).sort();
  if (!days.length) return "";
  const hoursOf = (entries: readonly WorkTimeInput[]) =>
    roundHours(entries.reduce((sum, time) => sum + personHours(time), 0));
  return lines([
    ...days.map((day) => {
      const entries = times.filter((time) => time.day === day);
      const names = unique(entries.map((time) => time.names)).join(", ");
      return `${formatDay(day)}: ${hoursLabel(hoursOf(entries))}${
        names ? ` (${names})` : ""
      }`;
    }),
    days.length > 1 && `Zusammen: ${hoursLabel(hoursOf(times))}`,
  ]);
}

function workDays(facts: ProjectFacts): string {
  const days = unique(facts.times.map((time) => time.day)).sort();
  return days.length
    ? periodText({ from: days[0], to: days[days.length - 1] })
    : periodText(facts.appointment);
}

/** Every value the project can fill in, by the key of the field. */
function allValues(facts: ProjectFacts): Record<string, string> {
  const { scope, roofs } = facts;
  const withModules = roofs.flatMap(({ modules }) =>
    modules ? [modules] : []
  );
  const roofTexts = roofs.map(
    (roof, index) => `Dachfläche ${index + 1}: ${roof.text}`
  );
  const fromCustomer = (value: string) => (value ? value + FROM_CUSTOMER : "");
  const material = lines(
    facts.material.map(
      (line) =>
        `${amount(line.quantity, line.unit)}${line.name}: ${whereItIs(line)}`
    )
  );
  return {
    project: facts.title,
    customer: facts.customerName,
    address: facts.address,
    appointment: periodText(facts.appointment),
    teams: lines(
      facts.teams.map(({ name, labels }) =>
        labels.length ? `${name}: ${labels.join(", ")}` : name
      )
    ),
    contactOffice: [facts.company.name, facts.company.phone]
      .filter(Boolean)
      .join(", "),
    contactSite: [facts.customerName, facts.phone].filter(Boolean).join(", "),
    work: workText(scope),
    material,
    power: fromCustomer(facts.kwp > 0 ? `${number(facts.kwp)} kWp` : ""),
    modules: fromCustomer(
      withModules.map(({ count, wp }) => `${count} × ${wp} Wp`).join(", ")
    ),
    strings: "",
    layout: lines(roofTexts.map(fromCustomer)),
    roofTilt: fromCustomer(
      unique(roofs.map((roof) => `${number(roof.tilt)}°`)).join(", ")
    ),
    covering: fromCustomer(
      unique(roofs.map((roof) => roof.covering)).join(", ")
    ),
    handover: scope.handover
      ? `Wir montieren bis einschließlich ${HANDOVER_OPTIONS[scope.handover].label}.`
      : "",
    suppliesOurs: lines(
      scope.components.map((key) => COMPONENT_OPTIONS[key].label)
    ),
    done: lines(
      facts.tasks.filter((task) => task.done).map((task) => task.title)
    ),
    remarks: lines(
      facts.tasks
        .filter((task) => !task.done)
        .map((task) => `Noch offen: ${task.title}`)
    ),
    extra: lines(
      facts.services
        .filter((service) => service.state === "checked")
        .sort((a, b) => a.day.localeCompare(b.day))
        .map(serviceText)
    ),
    hours: hoursText(facts.times),
    installed: lines(
      facts.material.map((line) => {
        const quantity = installedQuantity(line);
        return (
          quantity !== null && `${amount(quantity, line.unit)}${line.name}`
        );
      })
    ),
  };
}

/** The values for a paper of this kind; "" where nothing is known. */
export function prefillPaper(
  kind: PaperKind,
  facts: ProjectFacts
): Record<string, string> {
  const known = allValues(facts);
  if (kind === "workReport") known.appointment = workDays(facts);
  return Object.fromEntries(
    paperFields(kind).map(({ key }) => [key, known[key] ?? ""])
  );
}
