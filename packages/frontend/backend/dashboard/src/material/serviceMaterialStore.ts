/** Which „Leistungen“ a material list is about. Server only. */
import SubmitModel from "../db/models/submit";
import { loadCalculationValues } from "../offers/calculationValuesStore";
import { isPlant, measureOf } from "../services/ofProject";
import {
  chosenServices,
  type ProjectOfServices,
  SERVICE_FIELDS,
  valuesOfProject,
} from "../services/serviceStore";
import { isFeatureOn } from "../platform/featureStore";
import { type MaterialService, usualMaterial } from "./serviceMaterial";

/**
 * [] for Photovoltaik alone, without a choice and while the function is off:
 * then the list looks as ever.
 */
export async function servicesOfMaterial(
  submitId: string
): Promise<MaterialService[]> {
  if (!(await isFeatureOn("services"))) return [];
  const submit = await SubmitModel.findById(
    submitId,
    SERVICE_FIELDS
  ).lean<ProjectOfServices>();
  if (!submit) return [];
  const chosen = await chosenServices(submit);
  if (chosen.every(isPlant)) return [];
  const [values, { services: prices }] = await Promise.all([
    valuesOfProject(submit),
    loadCalculationValues(),
  ]);
  return chosen.map((service) => ({
    key: service.key,
    name: service.name,
    usual: isPlant(service)
      ? []
      : usualMaterial(
          service,
          prices,
          measureOf(service, submit, values)?.value ?? null
        ),
  }));
}
