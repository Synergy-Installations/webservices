/**
 * What a company billed for jobs of others. It has no Anfrage of its own for
 * them, so they stand apart from „Zahlungen“ and „Umsatz“. Pure.
 */
import { sumCents } from "../platform/money";
import { INCOMING_STATES, type IncomingState } from "./settlement";

export interface JobMoney {
  invoiceId: string;
  jobId: string;
  /** „Rechnung 2027-004“ */
  name: string;
  /** The company it was written to. */
  customer: string;
  /** What the job was about. */
  title: string;
  issuedOn: string;
  dueDay: string;
  netCents: number;
  grossCents: number;
  /** A Stornorechnung takes its amount back and is never paid. */
  isStorno: boolean;
  /** As the other company has it; null: it did not get it yet. */
  state: IncomingState | null;
  paidOn: string | null;
}

/** The badge, in the words of „Aufträge“. */
export const jobMoneyState = ({ state }: Pick<JobMoney, "state">) =>
  state
    ? INCOMING_STATES[state]
    : ({ name: "Nicht angekommen", tone: "warning" } as const);

/** Still to be paid by the other company. */
export const isOpenJobMoney = ({
  isStorno,
  state,
}: Pick<JobMoney, "isStorno" | "state">): boolean =>
  !isStorno && state !== "paid" && state !== "cancelled";

/** Open ones first, the one due next on top; then the paid ones. */
export const sortedJobMoney = (rows: readonly JobMoney[]): JobMoney[] => [
  ...rows
    .filter(isOpenJobMoney)
    .sort((a, b) => a.dueDay.localeCompare(b.dueDay)),
  ...rows
    .filter(({ state }) => state === "paid")
    .sort((a, b) => (b.paidOn ?? "").localeCompare(a.paidOn ?? "")),
];

export const openJobCents = (rows: readonly JobMoney[]): number =>
  sumCents(rows.filter(isOpenJobMoney).map(({ grossCents }) => grossCents));
