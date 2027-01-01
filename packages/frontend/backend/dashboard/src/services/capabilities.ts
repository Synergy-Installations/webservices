/**
 * What a team can do besides the questions of the website: trades that only
 * other services need. They stand next to the existing ones and change none
 * of them (scheduling/capabilities.ts). Pure.
 */
import { capabilityKey } from "../scheduling/capabilities";

export const TRADE_GROUP = "gewerke";
export const TRADE_GROUP_TITLE = "Fachrichtungen";

const TRADES = {
  elektroinstallation: "Elektroinstallation",
  kaeltetechnik: "Kältetechnik",
  hydraulik: "Heizung und Hydraulik",
  dacharbeiten: "Arbeiten am Dach",
  fundamente: "Fundamente und Sockel",
} as const;
type Trade = keyof typeof TRADES;

export const tradeKey = (trade: Trade): string =>
  capabilityKey(TRADE_GROUP, trade);

export interface TradeOption {
  key: string;
  title: string;
}

export const TRADE_OPTIONS: readonly TradeOption[] = (
  Object.keys(TRADES) as Trade[]
).map((trade) => ({ key: tradeKey(trade), title: TRADES[trade] }));

/** The name of a trade, null for every other capability. */
export const tradeTitle = (key: string): string | null =>
  TRADE_OPTIONS.find((option) => option.key === key)?.title ?? null;
