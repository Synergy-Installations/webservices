/**
 * The material list of a project with „Leistungen“: which of them a line can
 * belong to, and what each usually needs. Pure.
 */
import {
  usualPositionQuantity,
  unitOfMeasure,
} from "../offers/serviceCalculation";
import type { Service } from "../services/definition";
import type { SubmitService } from "../services/ofProject";
import { type PricesByService, pricesOf } from "../services/positions";
import type { Unit } from "./groups";

export interface UsualMaterial {
  name: string;
  unit: Unit;
  /** Null: somebody has to measure or count it. */
  quantity: number | null;
}

export interface MaterialService extends SubmitService {
  /** Names only, never a price: Monteure see the list as well. */
  usual: UsualMaterial[];
}

/** The material among the typical positions of a service. */
export function usualMaterial(
  service: Pick<Service, "key" | "origin" | "measure">,
  prices: PricesByService | undefined,
  /** „Kennzahl“ of the project; null: not known. */
  units: number | null
): UsualMaterial[] {
  return pricesOf(service, prices)
    .positions.filter(
      ({ group }) => group === "material" || group === "smallParts"
    )
    .map((position): UsualMaterial => {
      if (position.unit !== "measure") {
        return {
          name: position.name,
          unit: position.unit,
          quantity: usualPositionQuantity(position, { units }),
        };
      }
      const unit = unitOfMeasure(service.measure.unit);
      return {
        name: position.name,
        unit: unit ?? "piece",
        // „10 kW“ do not say how many pieces that is.
        quantity: unit ? units : null,
      };
    });
}

/** One heading of the list. */
export interface MaterialPart<T> {
  /** "" = for the whole project. */
  key: string;
  name: string;
  lines: T[];
}

/**
 * The lines under their services. One part without a name unless there are
 * at least two services and one of them has a line.
 */
export function materialParts<T extends { service?: string }>(
  lines: readonly T[],
  services: readonly SubmitService[] = []
): MaterialPart<T>[] {
  const keyOf = ({ service }: T) =>
    services.some(({ key }) => key === service) ? service : "";
  if (services.length < 2 || lines.every((line) => !keyOf(line))) {
    return [{ key: "", name: "", lines: [...lines] }];
  }
  return [...services, { key: "", name: FOR_THE_PROJECT }]
    .map(({ key, name }) => ({
      key,
      name,
      lines: lines.filter((line) => keyOf(line) === key),
    }))
    .filter((part) => part.lines.length > 0);
}

/** The words above what belongs to no single service. */
export const FOR_THE_PROJECT = "Für das ganze Projekt";
