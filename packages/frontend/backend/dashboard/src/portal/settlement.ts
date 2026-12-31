/**
 * „Abrechnung mit Subfirmen“: the invoice of a Subfirma to the company it
 * worked for, and what happens to it there. Pure.
 *
 * The invoice itself is one of the Subfirma (closing/invoice.ts), with a
 * number of its own. The other side gets a copy that never changes.
 */
import type {
  InvoiceContent,
  InvoiceDeduction,
  InvoiceLine,
} from "../closing/invoice";
import { INVOICE_LIMITS } from "../closing/invoice";
import { roundHours } from "../orders/workTime";
import { formatDay } from "../platform/inputs";
import type { AssignmentSide } from "./guestRules";

export const SETTLEMENT_KINDS = {
  full: "Rechnung",
  partial: "Teilrechnung",
} as const;
export type SettlementKind = keyof typeof SETTLEMENT_KINDS;

export interface SettlementFacts {
  scope: string;
  from: string;
  to: string;
  /** Agreed for the whole job; null: by hours. */
  amountCents: number | null;
  /** When the job was accepted. */
  agreedOn: string;
  /** What the people of the Subfirma wrote down, never a price of the other. */
  hours: { day: string; hours: number }[];
  extras: { id: string; day: string; what: string; hours: number }[];
  /** Name and address of the other company, one per line. */
  recipient: string;
  customerUid: string;
  paymentDays: number;
}

const open = { unitCents: null, price: null };

/** A first draft to work on: what was done, and what was agreed. */
export function settlementDraft(
  kind: SettlementKind,
  facts: SettlementFacts,
  deductions: readonly InvoiceDeduction[],
  today: string
): InvoiceContent {
  const { amountCents, hours, extras, scope } = facts;
  const total = roundHours(hours.reduce((sum, entry) => sum + entry.hours, 0));
  const days = new Set(hours.map(({ day }) => day)).size;
  const lines: InvoiceLine[] = [
    ...(amountCents !== null
      ? [
          {
            id: "amount",
            description: scope,
            detail: "Vereinbarter Betrag",
            quantity: 1,
            unit: "flat" as const,
            unitCents: amountCents,
            price: {
              source: "Vereinbart im Auftrag",
              assumed: false,
              asOf: facts.agreedOn,
            },
          },
        ]
      : total > 0
        ? [
            {
              id: "hours",
              description: "Arbeitsstunden",
              detail: `${days === 1 ? "1 Tag" : `${days} Tage`} laut Aufzeichnung`,
              quantity: total,
              unit: "hour" as const,
              ...open,
            },
          ]
        : []),
    ...extras.map((extra) => ({
      id: `extra:${extra.id}`,
      description: `Zusatzleistung: ${extra.what}`.slice(
        0,
        INVOICE_LIMITS.description
      ),
      detail: formatDay(extra.day),
      quantity: extra.hours || 1,
      unit: extra.hours ? ("hour" as const) : ("flat" as const),
      ...open,
    })),
  ].slice(0, INVOICE_LIMITS.lines);

  const worked = [...hours, ...extras].map(({ day }) => day).sort();
  const last = facts.to < today ? facts.to : today;
  const isLast = kind === "full";
  return {
    // With something taken off it is a Schlussrechnung.
    kind: isLast && deductions.length ? "final" : kind,
    title: scope.slice(0, INVOICE_LIMITS.title),
    recipient: facts.recipient,
    customerType: "company",
    customerUid: facts.customerUid,
    offerNumber: "",
    serviceFrom: worked[0] ?? facts.from,
    serviceTo: worked.at(-1) ?? (last < facts.from ? facts.from : last),
    paymentDays: facts.paymentDays,
    intro: "",
    note: "",
    tax: { rate: 20 },
    lines,
    deductions: isLast ? [...deductions] : [],
  };
}

/* At the other company ----------------------------------------------- */

export const INCOMING_STATES = {
  received: { name: "Zu prüfen", tone: "warning" },
  asked: { name: "Rückfrage offen", tone: "warning" },
  approved: { name: "Freigegeben", tone: "info" },
  paid: { name: "Bezahlt", tone: "success" },
  cancelled: { name: "Storniert", tone: "neutral" },
} as const;
export type IncomingState = keyof typeof INCOMING_STATES;

export const INCOMING_ACTIONS = [
  "ask",
  "answer",
  "approve",
  "pay",
  "cancel",
] as const;
export type IncomingAction = (typeof INCOMING_ACTIONS)[number];

const STEPS: Record<
  IncomingAction,
  { side: AssignmentSide; from: readonly IncomingState[]; to: IncomingState }
> = {
  ask: { side: "owner", from: ["received", "approved"], to: "asked" },
  answer: { side: "guest", from: ["asked"], to: "received" },
  approve: { side: "owner", from: ["received", "asked"], to: "approved" },
  pay: { side: "owner", from: ["approved"], to: "paid" },
  // The Subfirma took it back with a Stornorechnung.
  cancel: {
    side: "guest",
    from: ["received", "asked", "approved", "paid"],
    to: "cancelled",
  },
};

export const incomingStep = (action: IncomingAction) => STEPS[action];

/** What this side can do now. */
export const incomingActions = (
  side: AssignmentSide,
  state: IncomingState
): IncomingAction[] =>
  INCOMING_ACTIONS.filter(
    (action) =>
      STEPS[action].side === side && STEPS[action].from.includes(state)
  );
