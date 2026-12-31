/**
 * An empty price list to fill in, for companies that upload one for the first
 * time. It has the right shape and no prices. Pure.
 */
import { COVERING_NAMES, FLAT_NAMES, type PvPriceList } from "./prices";

const KWP = [0, 5, 10, 15, 20, 30];
const STORAGE = [0, 5, 10, 15, 20];
const SYSTEM = "Standard";

export function samplePriceList(today: string): PvPriceList {
  const roofs = Array.from(
    new Set([...Object.values(COVERING_NAMES), ...FLAT_NAMES])
  );
  const table = () => KWP.map(() => STORAGE.map(() => [0, 0, 0, 0]));
  const surcharges = () => roofs.map(() => 0);
  return {
    KW: KWP,
    ST: STORAGE,
    CONS: roofs,
    P: { Privat: { [SYSTEM]: table() }, Firma: { [SYSTEM]: table() } },
    C: {
      Privat: { [SYSTEM]: surcharges() },
      Firma: { [SYSTEM]: surcharges() },
    },
    stand: today,
  };
}

/** False for the empty one: visitors must not see „0 €“. */
export const hasPrices = ({ P }: Pick<PvPriceList, "P">): boolean =>
  Object.values(P).every((systems) =>
    Object.values(systems).every((table) =>
      table.some((row) => row.some((parts) => parts.some((part) => part > 0)))
    )
  );
