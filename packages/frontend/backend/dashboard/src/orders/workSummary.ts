/**
 * What the work on an Anfrage came to: hours, km, extra work, open tasks and
 * used material — pure. For the page „Vor Ort“, the Arbeitsdokumentation and
 * the closing of the project. Read it with `workSummary` (workStore.ts).
 */
import type { MaterialLine } from "../material/billOfMaterials";
import {
  installedQuantity,
  isHere,
  MaterialStatus,
} from "../material/materialStatus";
import { sumCents } from "../platform/money";
import { extraHours, ExtraService } from "./extraServices";
import { countTasks, StepTask } from "./stepTasks";
import { personHours, roundHours, WorkTimeInput } from "./workTime";

export interface WorkSummary {
  /** Hours of all people together. */
  hours: {
    /** Written down as working time. */
    regular: number;
    /** Of the Zusatzleistungen, without those that were given back. */
    extra: number;
    total: number;
  };
  /** Days with work, each once, in order. */
  days: string[];
  km: number;
  extraServices: {
    total: number;
    /** Not checked yet, or given back. */
    unchecked: number;
    /** Checked, but nobody entered a price. */
    withoutPrice: number;
    /** Shown to the customer and not confirmed yet. */
    waitingForCustomer: number;
    confirmed: number;
    /** Net sum of the checked ones that have a price. */
    priceCents: number;
    /** One of these prices is only an assumption. */
    hasAssumedPrice: boolean;
  };
  tasks: { total: number; open: number; withoutPhoto: number };
  material: {
    total: number;
    /** Not here yet. */
    missing: number;
    /** What was really used; only lines that are „Verbaut“. */
    installed: {
      lineId: string;
      articleId: string | null;
      name: string;
      unit: MaterialLine["unit"];
      planned: number;
      installed: number;
    }[];
  };
}

export function summarizeWork(input: {
  times: readonly WorkTimeInput[];
  services: readonly ExtraService[];
  steps: readonly { tasks?: StepTask[] | null }[];
  material: readonly (MaterialLine & MaterialStatus & { _id: string })[];
}): WorkSummary {
  const { times, services, steps, material } = input;
  const sum = (values: number[]) =>
    roundHours(values.reduce((total, value) => total + value, 0));

  const counted = services.filter((service) => service.state !== "returned");
  const checked = services.filter((service) => service.state === "checked");
  const prices = checked.flatMap(({ price }) => (price ? [price] : []));
  const regular = sum(times.map(personHours));
  const extra = sum(counted.map(extraHours));
  const tasks = steps.map((step) => countTasks(step.tasks ?? []));

  return {
    hours: { regular, extra, total: roundHours(regular + extra) },
    days: Array.from(
      new Set([...times, ...counted].map((entry) => entry.day))
    ).sort(),
    km: sum([...times, ...counted].map((entry) => entry.km)),
    extraServices: {
      total: services.length,
      unchecked: services.length - checked.length,
      withoutPrice: checked.length - prices.length,
      waitingForCustomer: services.filter(
        (service) => service.sharedAt && !service.confirmed
      ).length,
      confirmed: services.filter((service) => service.confirmed).length,
      priceCents: sumCents(prices.map((price) => price.cents)),
      hasAssumedPrice: prices.some((price) => price.assumed),
    },
    tasks: {
      total: tasks.reduce((all, { total }) => all + total, 0),
      open: tasks.reduce((all, { total, done }) => all + total - done, 0),
      withoutPhoto: tasks.reduce((all, count) => all + count.withoutPhoto, 0),
    },
    material: {
      total: material.length,
      missing: material.filter((line) => !isHere(line)).length,
      installed: material.flatMap((line) => {
        const quantity = installedQuantity(line);
        return quantity === null
          ? []
          : [
              {
                lineId: line._id,
                articleId: line.articleId,
                name: line.name,
                unit: line.unit,
                planned: line.quantity,
                installed: quantity,
              },
            ];
      }),
    },
  };
}
