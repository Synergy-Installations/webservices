/**
 * The payment service Stripe. Server only; the only file that knows it.
 * Written for the API version that comes with the package `stripe`
 * (2026-12-16.endive); read its changes before a new major version.
 *
 * Errors never go on as they are: they could name the key in use.
 */
import { createHash } from "node:crypto";
import Stripe from "stripe";
import type { CouponValue } from "./coupons";
import {
  BadSignature,
  type BillingGateway,
  type ChangePreview,
  type CheckoutInput,
  type GatewayCheckout,
  type GatewayCustomer,
  type GatewayEvent,
  type GatewayInvoice,
  type GatewayItem,
  type GatewaySubscription,
  type NewPrice,
  PaymentRefused,
} from "./gateway";
import type { BillingInterval } from "./plans";
import { type SubscriptionState } from "./subscriptionRules";
import { isEuCountry } from "./vat";

/** Marks what the dashboard made there, to find it again. */
const SOURCE = "dashboard";
const CURRENCY = "eur";

/** What the webhook has to send (docs/abos.md). Others are ignored. */
export const STRIPE_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.pending_update_applied",
  "customer.subscription.pending_update_expired",
  "customer.updated",
  "invoice.finalized",
  "invoice.finalization_failed",
  "invoice.paid",
  "invoice.payment_action_required",
  "invoice.payment_failed",
  "invoice.voided",
  "invoice.marked_uncollectible",
] as const;

const STATES: Record<string, SubscriptionState> = {
  trialing: "trial",
  active: "active",
  past_due: "pastDue",
  unpaid: "pastDue",
  paused: "pastDue",
  canceled: "ended",
  incomplete_expired: "ended",
  // Not paid for the first time yet: nothing counts.
  incomplete: "none",
};

const toDate = (seconds: number): Date => new Date(seconds * 1000);
const dateOrNull = (seconds: number | null | undefined): Date | null =>
  seconds ? toDate(seconds) : null;
const toSeconds = (date: Date): number => Math.floor(date.getTime() / 1000);
const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);
/** Expanded, and not deleted. */
const whole = <T extends object>(value: T | string | null | undefined) =>
  value && typeof value === "object" && !("deleted" in value && value.deleted)
    ? (value as T)
    : null;

/** Repeating with other values must not run into the answer of before. */
const withValues = (key: string, values: unknown): string =>
  `${key}:${createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 16)}`;

const isMissing = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === "resource_missing";

/** Null instead of an error if Stripe does not know it. */
async function orNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    if (isMissing(error)) return null;
    throw safe(error);
  }
}

/** The error without anything that could hold a key or personal data. */
function safe(error: unknown): Error {
  if (error instanceof PaymentRefused || error instanceof BadSignature) {
    return error;
  }
  const { type, code, decline_code, requestId, statusCode } = (error ??
    {}) as Record<string, unknown>;
  if (type === "StripeCardError") {
    return new PaymentRefused(
      "Die Zahlung wurde abgelehnt. Bitte unter „Zahlungsart und Rechnungen“ eine andere Karte oder ein Konto hinterlegen."
    );
  }
  const details = [type, code, decline_code, statusCode, requestId]
    .filter(Boolean)
    .join(" ");
  return new Error(`Stripe: ${details || "no answer"}`);
}

async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw safe(error);
  }
}

/* ------------------------------------------------------------------ */
/* Reading                                                              */
/* ------------------------------------------------------------------ */

interface PricedItem {
  price: Stripe.Price;
  quantity: number;
}

/** What the prices say: which plan, how many persons, for how much. */
function readItems(items: readonly PricedItem[]) {
  const slotOf = ({ price }: PricedItem) => price.metadata?.slot;
  const base = items.find((item) => slotOf(item) === "base");
  const person = items.find((item) => slotOf(item) === "person");
  if (!base?.price.metadata?.planId) return null;
  return {
    planId: base.price.metadata.planId,
    interval: (base.price.recurring?.interval === "year"
      ? "year"
      : "month") as BillingInterval,
    persons: person?.quantity ?? 0,
    baseCents: base.price.unit_amount ?? 0,
    personCents: person?.price.unit_amount ?? 0,
  };
}

function paidWith(method: Stripe.PaymentMethod | null): string {
  if (!method) return "";
  if (method.card) return `Karte •••• ${method.card.last4}`;
  if (method.sepa_debit) return `Konto •••• ${method.sepa_debit.last4 ?? ""}`;
  return method.type === "link" ? "Link" : "Andere Zahlungsart";
}

/** The own one of the subscription wins, as at Stripe. */
const methodsOf = (subscription: Stripe.Subscription) => ({
  own: whole<Stripe.PaymentMethod>(subscription.default_payment_method),
  general: whole<Stripe.PaymentMethod>(
    whole<Stripe.Customer>(subscription.customer as Stripe.Customer)
      ?.invoice_settings?.default_payment_method
  ),
});

export function readStripeSubscription(
  subscription: Stripe.Subscription
): GatewaySubscription {
  const items = readItems(
    subscription.items.data.map(({ price, quantity }) => ({
      price,
      quantity: quantity ?? 0,
    }))
  );
  const [first] = subscription.items.data;
  const now = dateOrNull(
    whole<Stripe.TestHelpers.TestClock>(subscription.test_clock)?.frozen_time
  );
  const state = STATES[subscription.status] ?? "none";
  const { own, general } = methodsOf(subscription);

  const schedule = whole<Stripe.SubscriptionSchedule>(subscription.schedule);
  const today = toSeconds(now ?? new Date());
  const next =
    schedule?.status === "active"
      ? schedule.phases.find((phase) => phase.start_date > today)
      : null;
  const nextItems =
    next &&
    readItems(
      next.items.flatMap(({ price, quantity }) => {
        const known = whole<Stripe.Price>(price as Stripe.Price);
        return known ? [{ price: known, quantity: quantity ?? 0 }] : [];
      })
    );

  // An open invoice of an active subscription is usually a SEPA payment on
  // its way: nobody should pay that a second time.
  const invoice = whole<Stripe.Invoice>(subscription.latest_invoice);
  const isOpen =
    invoice?.status === "open" &&
    invoice.amount_remaining > 0 &&
    (state === "pastDue" || !!subscription.pending_update);

  return {
    id: subscription.id,
    customerId: idOf(subscription.customer) ?? "",
    state,
    planId: items?.planId ?? null,
    interval: items?.interval ?? "month",
    persons: items?.persons ?? 0,
    baseCents: items?.baseCents ?? 0,
    personCents: items?.personCents ?? 0,
    startedAt: toDate(subscription.start_date),
    trialEndsAt: dateOrNull(subscription.trial_end),
    periodStart: dateOrNull(first?.current_period_start),
    periodEnd: dateOrNull(first?.current_period_end),
    cancelAtPeriodEnd:
      state !== "ended" &&
      (subscription.cancel_at_period_end || subscription.cancel_at !== null),
    endedAt: dateOrNull(subscription.ended_at),
    planned:
      next && nextItems ? { ...nextItems, at: toDate(next.start_date) } : null,
    openInvoice:
      isOpen && invoice
        ? {
            url: invoice.hosted_invoice_url ?? null,
            grossCents: invoice.amount_remaining,
            since: toDate(
              invoice.status_transitions.finalized_at ?? invoice.created
            ),
          }
        : null,
    hasPendingChange: !!subscription.pending_update,
    paidWith: paidWith(own ?? general),
    taxPercent: subscription.default_tax_rates?.[0]?.percentage ?? null,
    now: now ?? new Date(),
  };
}

/** What it is about: after a change the first line only gives money back. */
const mainLine = (invoice: Stripe.Invoice): string =>
  [...(invoice.lines?.data ?? [])].sort((a, b) => b.amount - a.amount)[0]
    ?.description ?? "";

/** Null for drafts and invoices over nothing (the trial). */
export function readStripeInvoice(
  invoice: Stripe.Invoice
): GatewayInvoice | null {
  if (!invoice.id || invoice.status === "draft" || invoice.total <= 0) {
    return null;
  }
  // Money given back later makes the invoice smaller.
  const gross = invoice.total - (invoice.post_payment_credit_notes_amount ?? 0);
  const net = Math.round(
    ((invoice.total_excluding_tax ?? invoice.total) * gross) / invoice.total
  );
  return {
    id: invoice.id,
    number: invoice.number ?? "",
    text: mainLine(invoice).slice(0, 300),
    state:
      invoice.status === "paid"
        ? "paid"
        : invoice.status === "open"
          ? "open"
          : "void",
    netCents: net,
    taxCents: gross - net,
    grossCents: gross,
    issuedAt: toDate(
      invoice.status_transitions.finalized_at ?? invoice.created
    ),
    dueAt: dateOrNull(invoice.due_date),
    paidAt: dateOrNull(invoice.status_transitions.paid_at),
    url: invoice.hosted_invoice_url ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* The service                                                          */
/* ------------------------------------------------------------------ */

const SUBSCRIPTION_PARTS = [
  "customer.invoice_settings.default_payment_method",
  "default_payment_method",
  "latest_invoice",
  "schedule.phases.items.price",
  "test_clock",
];

export function stripeGateway(
  mode: "live" | "test",
  key: string,
  webhookSecret: string | undefined,
  client: Stripe = new Stripe(key, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    telemetry: false,
  })
): BillingGateway {
  const stripe = client.v1;
  const taxRates = new Map<number, string>();
  let portal: string | null = null;

  /** Tax rates never change at Stripe: a new per cent is a new one. */
  async function taxRate(percent: number): Promise<string> {
    const known = taxRates.get(percent);
    if (known) return known;
    const { data } = await stripe.taxRates.list({ active: true, limit: 100 });
    const found =
      data.find(
        (rate) =>
          rate.metadata?.source === SOURCE &&
          !rate.inclusive &&
          rate.percentage === percent
      ) ??
      (await stripe.taxRates.create(
        {
          display_name: "USt.",
          percentage: percent,
          inclusive: false,
          country: "AT",
          jurisdiction: "AT",
          tax_type: "vat",
          metadata: { source: SOURCE },
        },
        { idempotencyKey: `tax:${percent}` }
      ));
    taxRates.set(percent, found.id);
    return found.id;
  }

  const load = (id: string) =>
    stripe.subscriptions.retrieve(id, { expand: SUBSCRIPTION_PARTS });

  /** The customer chose another card in the portal: it counts here too. */
  async function useNewestMethod(subscription: Stripe.Subscription) {
    const { own, general } = methodsOf(subscription);
    if (!own || !general || own.id === general.id) return subscription;
    if (general.created <= own.created) return subscription;
    if (STATES[subscription.status] === "ended") return subscription;
    return stripe.subscriptions.update(
      subscription.id,
      { default_payment_method: general.id, expand: SUBSCRIPTION_PARTS },
      { idempotencyKey: `method:${subscription.id}:${general.id}` }
    );
  }

  async function syncTaxId(customerId: string, uid: string, country: string) {
    // Stripe only knows the form of numbers of the EU by itself.
    const wanted = isEuCountry(country) ? uid : "";
    const { data } = await stripe.customers.listTaxIds(customerId, {
      limit: 20,
    });
    if (wanted && !data.some(({ value }) => value === wanted)) {
      try {
        await stripe.customers.createTaxId(customerId, {
          type: "eu_vat",
          value: wanted,
        });
      } catch (error) {
        // The number stands on the page „Abo“ all the same.
        console.error("STRIPE_TAX_ID_REFUSED", safe(error).message);
      }
    }
    for (const taxId of data) {
      if (taxId.value !== wanted) {
        await stripe.customers.deleteTaxId(customerId, taxId.id);
      }
    }
  }

  /** The items of the change, next to those the subscription has. */
  function changedItems(
    subscription: Stripe.Subscription,
    items: readonly GatewayItem[]
  ) {
    const open = [...items];
    const params: Stripe.SubscriptionUpdateParams.Item[] = [];
    for (const item of subscription.items.data) {
      const index = open.findIndex(
        ({ slot }) => slot === item.price.metadata?.slot
      );
      if (index < 0) params.push({ id: item.id, deleted: true });
      else {
        const [{ priceId, quantity }] = open.splice(index, 1);
        params.push({ id: item.id, price: priceId, quantity });
      }
    }
    for (const { priceId, quantity } of open) {
      params.push({ price: priceId, quantity });
    }
    return params;
  }

  async function release(subscription: Stripe.Subscription, key: string) {
    const scheduleId = idOf(subscription.schedule);
    if (!scheduleId) return;
    await stripe.subscriptionSchedules.release(
      scheduleId,
      {},
      { idempotencyKey: `${key}:release` }
    );
  }

  /** Invoices only, and how to pay: everything else happens on our page. */
  async function portalConfiguration(): Promise<string> {
    if (portal) return portal;
    const { data } = await stripe.billingPortal.configurations.list({
      active: true,
      limit: 100,
    });
    const found =
      data.find(({ metadata }) => metadata?.source === SOURCE) ??
      (await stripe.billingPortal.configurations.create(
        {
          business_profile: { headline: "Zahlungsart und Rechnungen" },
          features: {
            invoice_history: { enabled: true },
            payment_method_update: { enabled: true },
            // Name, address and UID decide about the tax: only on our page.
            customer_update: { enabled: false },
            subscription_cancel: { enabled: false },
            subscription_update: { enabled: false },
          },
          metadata: { source: SOURCE },
        },
        { idempotencyKey: "portal:1" }
      ));
    portal = found.id;
    return portal;
  }

  /** Whose is it? The company stands in the metadata we gave it. */
  async function companyOf(object: {
    metadata?: Stripe.Metadata | null;
    customer?: string | { id: string } | null;
    parent?: Stripe.Invoice.Parent | null;
    object?: string;
    id?: string;
  }): Promise<string | null> {
    const named =
      object.metadata?.companyId ??
      object.parent?.subscription_details?.metadata?.companyId;
    if (named) return named;
    const customerId = idOf(object.customer);
    if (!customerId) return null;
    const customer = whole<Stripe.Customer>(
      (await orNull(stripe.customers.retrieve(customerId))) as Stripe.Customer
    );
    return customer?.metadata?.companyId ?? null;
  }

  async function toEvent(event: Stripe.Event): Promise<GatewayEvent> {
    const isOurs = (STRIPE_EVENTS as readonly string[]).includes(event.type);
    return {
      id: event.id,
      type: event.type,
      companyId: isOurs
        ? await companyOf(event.data.object as Parameters<typeof companyOf>[0])
        : null,
    };
  }

  return {
    mode,

    async hasPrice(priceId) {
      const price = await orNull(stripe.prices.retrieve(priceId));
      return !!price?.active;
    },
    createPrice: ({ planId, name, slot, interval, cents }: NewPrice) =>
      call(async () => {
        const params: Stripe.PriceCreateParams = {
          currency: CURRENCY,
          unit_amount: cents,
          recurring: { interval },
          tax_behavior: "exclusive",
          product_data: { name },
          metadata: { source: SOURCE, planId, slot },
        };
        const price = await stripe.prices.create(params, {
          idempotencyKey: withValues("price", params),
        });
        return price.id;
      }),

    async hasCoupon(couponId) {
      return !!(await orNull(stripe.coupons.retrieve(couponId)))?.valid;
    },
    createCoupon: (code: string, { percent, cents, months }: CouponValue) =>
      call(async () => {
        const params: Stripe.CouponCreateParams = {
          name: code,
          ...(percent !== null
            ? { percent_off: percent }
            : { amount_off: cents ?? 0, currency: CURRENCY }),
          ...(months === null
            ? { duration: "forever" as const }
            : { duration: "repeating" as const, duration_in_months: months }),
          metadata: { source: SOURCE },
        };
        const coupon = await stripe.coupons.create(params, {
          idempotencyKey: withValues("coupon", params),
        });
        return coupon.id;
      }),

    saveCustomer: (id: string | null, customer: GatewayCustomer) =>
      call(async () => {
        const params = {
          name: customer.name,
          email: customer.email,
          address: {
            line1: customer.street,
            postal_code: customer.postalCode,
            city: customer.city,
            country: customer.country,
          },
          preferred_locales: ["de"],
          tax_exempt: customer.isTaxed
            ? ("none" as const)
            : customer.isReverseCharge
              ? ("reverse" as const)
              : ("exempt" as const),
          invoice_settings: { footer: customer.note },
          metadata: { source: SOURCE, companyId: customer.companyId },
        };
        const known = id
          ? whole<Stripe.Customer>(
              (await orNull(
                stripe.customers.retrieve(id)
              )) as Stripe.Customer | null
            )
          : null;
        const saved = known
          ? await stripe.customers.update(known.id, params)
          : await stripe.customers.create(params, {
              // A deleted one gets a new one, not the answer of back then.
              idempotencyKey: withValues("customer", [id, params]),
            });
        await syncTaxId(saved.id, customer.uid, customer.country);
        return saved.id;
      }),

    startCheckout: (input: CheckoutInput, key: string) =>
      call(async () => {
        const metadata = { source: SOURCE, companyId: input.companyId };
        const params: Stripe.Checkout.SessionCreateParams = {
          mode: "subscription",
          customer: input.customerId,
          client_reference_id: input.companyId,
          line_items: input.items.map(({ priceId, quantity }) => ({
            price: priceId,
            quantity,
          })),
          allowed_payment_method_types: ["card", "sepa_debit"],
          payment_method_collection:
            input.trialDays > 0 && !input.needsPayment
              ? "if_required"
              : "always",
          ...(input.couponId
            ? { discounts: [{ coupon: input.couponId }] }
            : {}),
          subscription_data: {
            billing_mode: { type: "flexible" },
            // Customers without tax have that in their own data.
            default_tax_rates: [await taxRate(input.taxPercent)],
            ...(input.trialDays > 0
              ? {
                  trial_period_days: input.trialDays,
                  // Without a card the open invoice asks for the money, like
                  // every other payment that did not come.
                  trial_settings: {
                    end_behavior: { missing_payment_method: "create_invoice" },
                  },
                }
              : {}),
            metadata,
          },
          metadata,
          locale: "de",
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
        };
        const session = await stripe.checkout.sessions.create(params, {
          idempotencyKey: withValues(key, params),
        });
        if (!session.url) throw new Error("Stripe: no address to pay");
        return { id: session.id, url: session.url };
      }),
    async readCheckout(id): Promise<GatewayCheckout | null> {
      const session = await orNull(stripe.checkout.sessions.retrieve(id));
      return (
        session && {
          state:
            session.status === "complete"
              ? "done"
              : session.status === "open"
                ? "open"
                : "expired",
          customerId: idOf(session.customer),
          subscriptionId: idOf(session.subscription),
        }
      );
    },
    async closeCheckout(id) {
      try {
        await stripe.checkout.sessions.expire(id);
        return true;
      } catch (error) {
        if (isMissing(error)) return true;
        const session = await call(() => stripe.checkout.sessions.retrieve(id));
        if (session.status === "open") throw safe(error);
        return session.status !== "complete";
      }
    },

    async readSubscription(id) {
      const subscription = await orNull(load(id).then(useNewestMethod));
      return subscription && readStripeSubscription(subscription);
    },
    async listInvoices(customerId) {
      const invoices = await orNull(
        stripe.invoices.list({ customer: customerId, limit: 24 })
      );
      return (invoices?.data ?? []).flatMap(
        (invoice) => readStripeInvoice(invoice) ?? []
      );
    },

    previewChange: (subscriptionId, items, at): Promise<ChangePreview> =>
      call(async () => {
        const subscription = await load(subscriptionId);
        if (subscription.status === "trialing") {
          return { dueCents: 0, taxCents: 0 };
        }
        const preview = await stripe.invoices.createPreview({
          subscription: subscriptionId,
          subscription_details: {
            items: changedItems(subscription, items),
            proration_behavior: "always_invoice",
            proration_date: toSeconds(at),
          },
        });
        return {
          dueCents: Math.max(0, preview.amount_due),
          taxCents: (preview.total_taxes ?? []).reduce(
            (sum, { amount }) => sum + amount,
            0
          ),
        };
      }),
    changeNow: (subscriptionId, items, at, key) =>
      call(async () => {
        const subscription = await load(subscriptionId);
        await release(subscription, key);
        const params: Stripe.SubscriptionUpdateParams = {
          items: changedItems(subscription, items),
          expand: ["latest_invoice"],
        };
        if (subscription.status === "trialing") {
          params.proration_behavior = "none";
        } else {
          params.proration_behavior = "always_invoice";
          params.proration_date = toSeconds(at);
          const { own, general } = methodsOf(subscription);
          // Only cards can wait with the change until they are charged. Of a
          // bank account the money comes days later.
          if ((own ?? general)?.card) {
            params.payment_behavior = params.items?.some(
              ({ deleted }) => deleted
            )
              ? "error_if_incomplete"
              : "pending_if_incomplete";
          }
        }
        const changed = await stripe.subscriptions.update(
          subscriptionId,
          params,
          { idempotencyKey: withValues(key, params) }
        );
        return {
          payUrl: changed.pending_update
            ? (whole<Stripe.Invoice>(changed.latest_invoice)
                ?.hosted_invoice_url ?? null)
            : null,
        };
      }),
    changeAtPeriodEnd: (subscriptionId, items, key) =>
      call(async () => {
        const subscription = await load(subscriptionId);
        const known = whole<Stripe.SubscriptionSchedule>(subscription.schedule);
        const schedule =
          known ??
          (await stripe.subscriptionSchedules.create(
            { from_subscription: subscriptionId },
            { idempotencyKey: `${key}:schedule` }
          ));
        const current =
          schedule.phases.find(
            ({ start_date }) =>
              start_date === schedule.current_phase?.start_date
          ) ?? schedule.phases[0];
        // Whatever is not named again would be gone.
        const shared = {
          default_tax_rates: (current.default_tax_rates ?? []).flatMap(
            (rate) => idOf(rate) ?? []
          ),
          discounts: current.discounts.flatMap(
            ({
              discount,
              coupon,
            }): Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[] => {
              const id = idOf(discount);
              const couponId = idOf(coupon);
              if (id) return [{ discount: id }];
              return couponId ? [{ coupon: couponId }] : [];
            }
          ),
          proration_behavior: "none" as const,
        };
        const [{ priceId }] = items;
        const next = await stripe.prices.retrieve(priceId);
        const params: Stripe.SubscriptionScheduleUpdateParams = {
          end_behavior: "release",
          proration_behavior: "none",
          phases: [
            {
              ...shared,
              start_date: current.start_date,
              end_date: current.end_date,
              items: current.items.map(({ price, quantity }) => ({
                price: idOf(price) ?? undefined,
                quantity,
              })),
            },
            {
              ...shared,
              // Once, then it goes on by itself.
              duration: {
                interval: next.recurring?.interval ?? "month",
                interval_count: 1,
              },
              items: items.map(({ priceId: price, quantity }) => ({
                price,
                quantity,
              })),
            },
          ],
        };
        await stripe.subscriptionSchedules.update(schedule.id, params, {
          idempotencyKey: withValues(key, params),
        });
      }),
    dropPlannedChange: (subscriptionId, key) =>
      call(async () => release(await load(subscriptionId), key)),
    setCancelAtPeriodEnd: (subscriptionId, cancel, key) =>
      call(async () => {
        // With a change that waits, Stripe refuses to cancel.
        if (cancel) await release(await load(subscriptionId), key);
        await stripe.subscriptions.update(
          subscriptionId,
          { cancel_at_period_end: cancel },
          { idempotencyKey: `${key}:${cancel}` }
        );
      }),
    cancelNow: (subscriptionId, key) =>
      call(async () => {
        const subscription = await orNull(load(subscriptionId));
        if (!subscription || STATES[subscription.status] === "ended") return;
        await stripe.subscriptions.cancel(
          subscriptionId,
          { invoice_now: false, prorate: false },
          { idempotencyKey: key }
        );
      }),
    setTaxPercent: (subscriptionId, percent, key) =>
      call(async () => {
        await stripe.subscriptions.update(
          subscriptionId,
          {
            default_tax_rates: [await taxRate(percent)],
            proration_behavior: "none",
          },
          { idempotencyKey: `${key}:${percent}` }
        );
      }),

    openPortal: (customerId, returnUrl) =>
      call(async () => {
        const session = await stripe.billingPortal.sessions.create({
          customer: customerId,
          configuration: await portalConfiguration(),
          return_url: returnUrl,
          locale: "de",
        });
        return session.url;
      }),

    async readEvent(rawBody, signature) {
      let event: Stripe.Event;
      try {
        if (!webhookSecret || !signature) throw new BadSignature();
        event = client.webhooks.constructEvent(
          rawBody,
          signature,
          webhookSecret
        );
      } catch {
        throw new BadSignature();
      }
      return toEvent(event);
    },
    listEvents: (since) =>
      call(async () => {
        const events: Stripe.Event[] = [];
        for await (const event of stripe.events.list({
          created: { gte: toSeconds(since) },
          types: [...STRIPE_EVENTS],
          limit: 100,
        })) {
          events.push(event);
          if (events.length >= 500) break;
        }
        const found: GatewayEvent[] = [];
        for (const event of events.reverse()) found.push(await toEvent(event));
        return found;
      }),
  };
}
