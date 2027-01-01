/**
 * The calculation an offer begins with: what the Anfrage says by itself
 * (prefill.ts), and for its „Leistungen“ their size, their usual positions
 * and how long they take. Server only.
 */
import { durationOf, isPlant, measureOf } from "../services/ofProject";
import { pricesOf } from "../services/positions";
import {
  chosenServices,
  type ProjectOfServices,
  valuesOfProject,
} from "../services/serviceStore";
import { type CalculationInput, withServices } from "./calculation";
import { loadCalculationValues } from "./calculationValuesStore";
import { prefillCalculation } from "./prefill";
import { type ServiceInput, withoutOwnServices } from "./serviceCalculation";

type Project = Parameters<typeof prefillCalculation>[0] & ProjectOfServices;

export async function startCalculation(
  submit: Project
): Promise<CalculationInput> {
  const start = prefillCalculation(submit);
  const chosen = await chosenServices(submit);
  const others = chosen.filter((service) => !isPlant(service));
  // Photovoltaik alone, or nobody has chosen anything: as ever.
  if (!others.length) return start;

  const plant = chosen.find(isPlant) ?? null;
  const [values, prices] = await Promise.all([
    valuesOfProject(submit),
    loadCalculationValues(),
  ]);
  let hours: number | null = 0;
  let persons = 0;
  const services = others.map((service): ServiceInput => {
    const measured = measureOf(service, submit, values);
    const time = durationOf(service, measured?.value ?? null);
    if (!time || time.isGuess) hours = null;
    else if (hours !== null) hours += time.hours;
    persons = Math.max(persons, time?.people ?? 0);
    return {
      key: service.key,
      name: service.name,
      origin: service.origin,
      label: measured?.label ?? "",
      unit: measured?.unit ?? "",
      units: measured?.value ?? null,
      positions: pricesOf(service, prices.services)
        .positions.filter(({ usual }) => usual)
        .map(({ id }) => ({ id, quantity: null })),
      articles: [],
    };
  });
  return withServices(
    {
      ...start,
      components: withoutOwnServices(start.components, others),
      // „Nur Dienstleistung“ would take the material of the others away.
      variant: "complete",
      // How long a plant takes, nobody has said: then the hours stay open.
      hours: plant ? null : hours,
      persons: plant || hours === null ? null : persons,
    },
    { services, plant: plant && { key: plant.key, name: plant.name } }
  );
}
