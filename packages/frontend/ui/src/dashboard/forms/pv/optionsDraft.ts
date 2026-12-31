/**
 * An own PV-Konfigurator while it is being changed: numbers can be empty,
 * amounts and postal codes are what somebody typed. Pure.
 */
import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import {
  centsToInput,
  parseEuro,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import type { Sourced } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import {
  PV_ASSUMPTION_KEYS,
  type PvAssumption,
  type PvOptions,
  writeRegions,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import type { TypedProvenance } from "../../offers/fields";

export interface TypedNumber extends TypedProvenance {
  value: number | null;
}

export interface TypedModule {
  key: string;
  name: string;
  wp: number | null;
}

export interface TypedExtra {
  key: string;
  name: string;
  text: string;
  /** „150,00“; null: without a price. */
  price: (TypedProvenance & { euros: string }) | null;
}

export interface PvDraft extends Pick<PvOptions, "countries" | "texts"> {
  regions: string;
  modules: TypedModule[];
  storage: { isOffered: boolean; sizes: (number | null)[] };
  extras: TypedExtra[];
  prices: {
    show: PvOptions["prices"]["show"];
    rangePercent: number | null;
    vatPercent: number | null;
  };
  assumptions: Record<PvAssumption, TypedNumber | null>;
}

const eachAssumption = <T>(
  read: (key: PvAssumption) => T
): Record<PvAssumption, T> =>
  Object.fromEntries(
    PV_ASSUMPTION_KEYS.map((key) => [key, read(key)])
  ) as Record<PvAssumption, T>;

export const draftOf = (options: PvOptions): PvDraft => ({
  ...options,
  regions: writeRegions(options),
  extras: options.extras.map(({ price, ...extra }) => ({
    ...extra,
    price: price && withEuros(price),
  })),
});

const withEuros = ({ value, ...basis }: Sourced<number>) => ({
  ...basis,
  euros: centsToInput(value),
});

/** As `parsePvOptions` reads it. */
export const typedOptions = (draft: PvDraft): Record<string, unknown> => ({
  ...draft,
  extras: draft.extras.map(({ price, ...extra }) => {
    if (!price) return { ...extra, price };
    const { euros, ...basis } = price;
    return { ...extra, price: { ...basis, value: parseEuro(euros) } };
  }),
  assumptions: eachAssumption((key) => draft.assumptions[key]),
});

const keysOf = (things: readonly { key: string }[]): Set<string> =>
  new Set(things.map(({ key }) => key));

export const newModule = (modules: readonly TypedModule[]): TypedModule => ({
  key: newKey("modul", keysOf(modules)),
  name: "",
  wp: null,
});

export const newExtra = (extras: readonly TypedExtra[]): TypedExtra => ({
  key: newKey("extra", keysOf(extras)),
  name: "",
  text: "",
  price: null,
});
