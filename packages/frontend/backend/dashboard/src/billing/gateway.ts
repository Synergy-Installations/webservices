/**
 * What the dashboard needs from a payment service. There are two: Stripe
 * (stripeGateway.ts) and a simulated one for development
 * (simulatedGateway.ts); currentGateway.ts chooses. „Auf Rechnung“ needs
 * none of them.
 *
 * What the service says is what counts: every answer here is asked for
 * fresh, the copy in our database only follows (subscriptionSync.ts).
 *
 * `key`: repeating a call with the same key does nothing a second time.
 */
import type { CouponValue } from "./coupons";
import type { BillingInterval } from "./plans";
import type {
  GatewayMode,
  PaymentState,
  SubscriptionState,
} from "./subscriptionRules";

export interface NewPrice {
  planId: string;
  /** Stands on the invoice. */
  name: string;
  slot: "base" | "person";
  interval: BillingInterval;
  cents: number;
}

export interface GatewayItem {
  slot: "base" | "person";
  priceId: string;
  quantity: number;
}

export interface GatewayCustomer {
  companyId: string;
  name: string;
  email: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  /** "" if there is none to show on the invoice. */
  uid: string;
  /** Does the customer pay tax? If not, `note` says why. */
  isTaxed: boolean;
  isReverseCharge: boolean;
  note: string;
}

export interface CheckoutInput {
  companyId: string;
  customerId: string;
  items: readonly GatewayItem[];
  taxPercent: number;
  trialDays: number;
  /** Ask for a card or account even if the trial costs nothing. */
  needsPayment: boolean;
  couponId: string | null;
  successUrl: string;
  cancelUrl: string;
}

export interface GatewayCheckout {
  state: "open" | "done" | "expired";
  customerId: string | null;
  subscriptionId: string | null;
}

export interface GatewaySubscription {
  id: string;
  customerId: string;
  state: SubscriptionState;
  /** From the prices it runs on; null if they are not ours. */
  planId: string | null;
  interval: BillingInterval;
  persons: number;
  baseCents: number;
  personCents: number;
  startedAt: Date;
  trialEndsAt: Date | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  endedAt: Date | null;
  /** The change that waits for the end of the period. */
  planned: {
    planId: string;
    interval: BillingInterval;
    persons: number;
    baseCents: number;
    personCents: number;
    at: Date;
  } | null;
  /** The invoice that is not paid. */
  openInvoice: { url: string | null; grossCents: number; since: Date } | null;
  /** A change that waits for its payment. */
  hasPendingChange: boolean;
  /** „Karte •••• 4242“ */
  paidWith: string;
  taxPercent: number | null;
  /** Today, for the service: another day only while testing. */
  now: Date;
}

export interface GatewayInvoice {
  id: string;
  number: string;
  text: string;
  state: PaymentState;
  netCents: number;
  taxCents: number;
  grossCents: number;
  issuedAt: Date;
  dueAt: Date | null;
  paidAt: Date | null;
  url: string | null;
}

export interface GatewayEvent {
  id: string;
  type: string;
  /** Whose; null if it is about nothing of ours. */
  companyId: string | null;
}

export interface ChangePreview {
  /** To pay at once, with tax. */
  dueCents: number;
  taxCents: number;
}

export interface BillingGateway {
  readonly mode: GatewayMode;

  hasPrice(priceId: string): Promise<boolean>;
  createPrice(price: NewPrice): Promise<string>;
  hasCoupon(couponId: string): Promise<boolean>;
  createCoupon(code: string, value: CouponValue): Promise<string>;

  /** Creates it, or brings it up to date. Returns the id. */
  saveCustomer(id: string | null, customer: GatewayCustomer): Promise<string>;

  startCheckout(
    input: CheckoutInput,
    key: string
  ): Promise<{ id: string; url: string }>;
  readCheckout(id: string): Promise<GatewayCheckout | null>;
  /** Nobody can pay there any more. False if somebody just did. */
  closeCheckout(id: string): Promise<boolean>;

  /** Null if the service does not know it. */
  readSubscription(id: string): Promise<GatewaySubscription | null>;
  /** The latest first, without those over nothing. */
  listInvoices(customerId: string): Promise<GatewayInvoice[]>;

  /** `at`: from when on the rest of the time counts. */
  previewChange(
    subscriptionId: string,
    items: readonly GatewayItem[],
    at: Date
  ): Promise<ChangePreview>;
  /** Changes at once. `payUrl`: only counts when this is paid. */
  changeNow(
    subscriptionId: string,
    items: readonly GatewayItem[],
    at: Date,
    key: string
  ): Promise<{ payUrl: string | null }>;
  changeAtPeriodEnd(
    subscriptionId: string,
    items: readonly GatewayItem[],
    key: string
  ): Promise<void>;
  /** Forgets the change that waits for the end of the period. */
  dropPlannedChange(subscriptionId: string, key: string): Promise<void>;
  setCancelAtPeriodEnd(
    subscriptionId: string,
    cancel: boolean,
    key: string
  ): Promise<void>;
  /** Ends it today, without money back. Only the operator does that. */
  cancelNow(subscriptionId: string, key: string): Promise<void>;
  setTaxPercent(
    subscriptionId: string,
    percent: number,
    key: string
  ): Promise<void>;

  /** Page of the service for invoices and the way of paying. */
  openPortal(customerId: string, returnUrl: string): Promise<string>;

  /** Throws `BadSignature` if it does not come from the service. */
  readEvent(rawBody: string, signature: string | null): Promise<GatewayEvent>;
  /** What happened since then, oldest first; for a webhook that was off. */
  listEvents(since: Date): Promise<GatewayEvent[]>;
}

export class BadSignature extends Error {
  constructor() {
    super("The message does not come from the payment service");
    this.name = "BadSignature";
  }
}

/**
 * The service refused, and somebody can do something about it. `message` is
 * a German sentence for the page.
 */
export class PaymentRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentRefused";
  }
}
