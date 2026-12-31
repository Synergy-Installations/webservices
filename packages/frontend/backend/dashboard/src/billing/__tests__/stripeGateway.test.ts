import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { BadSignature, PaymentRefused } from "../gateway";
import {
  readStripeInvoice,
  readStripeSubscription,
  stripeGateway,
} from "../stripeGateway";

/**
 * What goes to Stripe and what comes of its answers. Nothing leaves this
 * computer: every call is replaced, only the check of the signature is real.
 */

const KEY = "sk_test_nurZumTesten";
const SECRET = "whsec_nurZumTesten";
const at = (text: string) => Math.floor(Date.parse(`${text}T10:00:00Z`) / 1000);

const price = (slot: "base" | "person", cents: number, interval = "month") => ({
  id: `price_${slot}_${cents}`,
  unit_amount: cents,
  recurring: { interval },
  metadata: { source: "synergie", planId: "plan1", slot },
});
const card = (id: string, created: number) => ({
  id,
  created,
  type: "card",
  card: { last4: "4242" },
});
const account = {
  id: "pm_sepa",
  created: 1,
  type: "sepa_debit",
  sepa_debit: { last4: "3204" },
};

const subscription = (more: object = {}) =>
  ({
    id: "sub_1",
    status: "active",
    customer: { id: "cus_1", invoice_settings: {} },
    default_payment_method: card("pm_1", 1),
    default_tax_rates: [{ percentage: 20 }],
    items: {
      data: [
        {
          id: "si_base",
          price: price("base", 10_000),
          quantity: 1,
          current_period_start: at("2027-01-01"),
          current_period_end: at("2027-02-01"),
        },
        { id: "si_person", price: price("person", 1_000), quantity: 2 },
      ],
    },
    start_date: at("2027-01-01"),
    trial_end: null,
    ended_at: null,
    cancel_at: null,
    cancel_at_period_end: false,
    schedule: null,
    pending_update: null,
    latest_invoice: null,
    test_clock: { frozen_time: at("2027-01-10") },
    ...more,
  }) as unknown as Stripe.Subscription;

const openInvoice = {
  id: "in_1",
  status: "open",
  amount_remaining: 14_400,
  hosted_invoice_url: "https://invoice.example.com",
  created: at("2027-01-01"),
  status_transitions: { finalized_at: at("2027-01-01") },
};

/** Every call of the service, replaced. */
const calls = {
  subscriptions: { retrieve: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  subscriptionSchedules: { create: vi.fn(), update: vi.fn(), release: vi.fn() },
  taxRates: { list: vi.fn(), create: vi.fn() },
  prices: { create: vi.fn(), retrieve: vi.fn() },
  customers: {
    create: vi.fn(),
    update: vi.fn(),
    retrieve: vi.fn(),
    listTaxIds: vi.fn(),
    createTaxId: vi.fn(),
    deleteTaxId: vi.fn(),
  },
  checkout: {
    sessions: { create: vi.fn(), expire: vi.fn(), retrieve: vi.fn() },
  },
  invoices: { createPreview: vi.fn(), list: vi.fn() },
  billingPortal: {
    configurations: { list: vi.fn(), create: vi.fn() },
    sessions: { create: vi.fn() },
  },
};
const real = new Stripe(KEY);
const gateway = stripeGateway("test", KEY, SECRET, {
  v1: calls,
  webhooks: real.webhooks,
} as unknown as Stripe);

const ITEMS = [
  { slot: "base", priceId: "price_new", quantity: 1 },
  { slot: "person", priceId: "price_person", quantity: 3 },
] as const;

beforeEach(() => {
  const reset = (value: object): void =>
    Object.values(value).forEach((entry) =>
      vi.isMockFunction(entry) ? entry.mockReset() : reset(entry)
    );
  reset(calls);
  calls.taxRates.list.mockResolvedValue({ data: [] });
  calls.taxRates.create.mockResolvedValue({ id: "txr_20" });
  calls.subscriptions.retrieve.mockResolvedValue(subscription());
  calls.subscriptions.update.mockResolvedValue(subscription());
});

describe("reading a subscription", () => {
  it("takes plan, prices and persons from the prices", () => {
    expect(readStripeSubscription(subscription())).toMatchObject({
      state: "active",
      planId: "plan1",
      interval: "month",
      persons: 2,
      baseCents: 10_000,
      personCents: 1_000,
      paidWith: "Karte •••• 4242",
      taxPercent: 20,
      cancelAtPeriodEnd: false,
      openInvoice: null,
      planned: null,
      now: new Date("2027-01-10T10:00:00Z"),
    });
  });

  it.each([
    ["trialing", "trial"],
    ["past_due", "pastDue"],
    ["unpaid", "pastDue"],
    ["canceled", "ended"],
    ["incomplete", "none"],
    ["incomplete_expired", "ended"],
  ])("%s is %s", (status, state) => {
    expect(readStripeSubscription(subscription({ status })).state).toBe(state);
  });

  it("knows both ways a subscription can be cancelled", () => {
    for (const more of [
      { cancel_at_period_end: true },
      { cancel_at: at("2027-02-01") },
    ]) {
      expect(readStripeSubscription(subscription(more)).cancelAtPeriodEnd).toBe(
        true
      );
    }
  });

  it("asks nobody to pay again what is on its way from the bank", () => {
    const withInvoice = { latest_invoice: openInvoice };
    expect(readStripeSubscription(subscription(withInvoice)).openInvoice).toBe(
      null
    );
    expect(
      readStripeSubscription(
        subscription({ ...withInvoice, status: "past_due" })
      ).openInvoice
    ).toMatchObject({
      grossCents: 14_400,
      url: "https://invoice.example.com",
    });
  });

  it("sees the change that waits", () => {
    const { planned } = readStripeSubscription(
      subscription({
        schedule: {
          id: "sub_sched_1",
          status: "active",
          phases: [
            { start_date: at("2027-01-01"), items: [] },
            {
              start_date: at("2027-02-01"),
              items: [{ price: price("base", 5_000), quantity: 1 }],
            },
          ],
        },
      })
    );
    expect(planned).toMatchObject({
      baseCents: 5_000,
      persons: 0,
      at: new Date("2027-02-01T10:00:00Z"),
    });
  });

  it("follows the way of paying that was chosen in the portal", async () => {
    calls.subscriptions.retrieve.mockResolvedValue(
      subscription({
        customer: {
          id: "cus_1",
          invoice_settings: { default_payment_method: card("pm_2", 2) },
        },
      })
    );
    await gateway.readSubscription("sub_1");
    expect(calls.subscriptions.update.mock.calls[0][1]).toMatchObject({
      default_payment_method: "pm_2",
    });
  });
});

describe("reading an invoice", () => {
  const INVOICE = {
    ...openInvoice,
    number: "SYN-0001",
    status: "paid",
    total: 12_000,
    total_excluding_tax: 10_000,
    due_date: null,
    lines: { data: [{ description: "1 × Paket Klein" }] },
    status_transitions: {
      finalized_at: at("2027-01-01"),
      paid_at: at("2027-01-02"),
    },
  } as unknown as Stripe.Invoice;

  it("splits net and tax, less what was given back", () => {
    expect(readStripeInvoice(INVOICE)).toMatchObject({
      state: "paid",
      netCents: 10_000,
      taxCents: 2_000,
      grossCents: 12_000,
      number: "SYN-0001",
    });
    expect(
      readStripeInvoice({ ...INVOICE, post_payment_credit_notes_amount: 6_000 })
    ).toMatchObject({ netCents: 5_000, taxCents: 1_000 });
  });

  it("leaves out drafts and the one over nothing", () => {
    expect(readStripeInvoice({ ...INVOICE, status: "draft" })).toBeNull();
    expect(readStripeInvoice({ ...INVOICE, total: 0 })).toBeNull();
  });
});

describe("ordering", () => {
  const INPUT = {
    companyId: "firma1",
    customerId: "cus_1",
    items: ITEMS,
    taxPercent: 20,
    trialDays: 0,
    needsPayment: true,
    couponId: null,
    successUrl: "https://example.com/abo?bezahlt=1",
    cancelUrl: "https://example.com/abo",
  };

  it("says whose it is, with the own tax rate and a key of its own", async () => {
    calls.checkout.sessions.create.mockResolvedValue({
      id: "cs_1",
      url: "https://checkout.example.com",
    });
    expect(await gateway.startCheckout(INPUT, "order:firma1:0")).toEqual({
      id: "cs_1",
      url: "https://checkout.example.com",
    });
    const [params, options] = calls.checkout.sessions.create.mock.calls[0];
    expect(params).toMatchObject({
      mode: "subscription",
      customer: "cus_1",
      payment_method_collection: "always",
      metadata: { companyId: "firma1" },
      subscription_data: {
        default_tax_rates: ["txr_20"],
        metadata: { companyId: "firma1" },
      },
    });
    expect(params).not.toHaveProperty("automatic_tax");
    expect(params.subscription_data).not.toHaveProperty("trial_period_days");
    expect(options.idempotencyKey).toMatch(/^order:firma1:0:/);

    await gateway.startCheckout(
      { ...INPUT, trialDays: 14, needsPayment: false },
      "order:firma1:0"
    );
    const [trial, next] = calls.checkout.sessions.create.mock.calls[1];
    expect(trial).toMatchObject({
      payment_method_collection: "if_required",
      subscription_data: { trial_period_days: 14 },
    });
    // Another order under the same key must not get the answer of the first.
    expect(next.idempotencyKey).not.toBe(options.idempotencyKey);
  });

  it("tells whether somebody just paid", async () => {
    calls.checkout.sessions.expire.mockRejectedValue(new Error("not open"));
    calls.checkout.sessions.retrieve.mockResolvedValue({ status: "complete" });
    expect(await gateway.closeCheckout("cs_1")).toBe(false);
    calls.checkout.sessions.retrieve.mockResolvedValue({ status: "expired" });
    expect(await gateway.closeCheckout("cs_1")).toBe(true);
  });

  it("keeps the tax of the customer up to date", async () => {
    calls.customers.create.mockResolvedValue({ id: "cus_9" });
    calls.customers.listTaxIds.mockResolvedValue({
      data: [{ id: "txi_old", value: "DE999999999" }],
    });
    await gateway.saveCustomer(null, {
      companyId: "firma1",
      name: "Muster GmbH",
      email: "rechnung@example.com",
      street: "Teststraße 1",
      postalCode: "12345",
      city: "Musterstadt",
      country: "DE",
      uid: "DE123456789",
      isTaxed: false,
      isReverseCharge: true,
      note: "Steuerschuld geht über",
    });
    expect(calls.customers.create.mock.calls[0][0]).toMatchObject({
      tax_exempt: "reverse",
      invoice_settings: { footer: "Steuerschuld geht über" },
      metadata: { companyId: "firma1" },
    });
    expect(calls.customers.createTaxId).toHaveBeenCalledWith("cus_9", {
      type: "eu_vat",
      value: "DE123456789",
    });
    expect(calls.customers.deleteTaxId).toHaveBeenCalledWith(
      "cus_9",
      "txi_old"
    );
  });
});

describe("changing", () => {
  const NOW = new Date("2027-01-10T10:00:00Z");

  it("waits for the card, and forgets what was planned first", async () => {
    calls.subscriptions.retrieve.mockResolvedValue(
      subscription({ schedule: { id: "sub_sched_1", phases: [] } })
    );
    calls.subscriptions.update.mockResolvedValue(
      subscription({ pending_update: {}, latest_invoice: openInvoice })
    );
    expect(await gateway.changeNow("sub_1", ITEMS, NOW, "now:1")).toEqual({
      payUrl: "https://invoice.example.com",
    });
    expect(calls.subscriptionSchedules.release).toHaveBeenCalled();
    expect(calls.subscriptions.update.mock.calls[0][1]).toMatchObject({
      payment_behavior: "pending_if_incomplete",
      proration_behavior: "always_invoice",
      proration_date: at("2027-01-10"),
      items: [
        { id: "si_base", price: "price_new", quantity: 1 },
        { id: "si_person", price: "price_person", quantity: 3 },
      ],
    });
  });

  it("does not wait for a bank account, and charges nothing in the trial", async () => {
    calls.subscriptions.retrieve.mockResolvedValue(
      subscription({ default_payment_method: account })
    );
    await gateway.changeNow("sub_1", ITEMS, NOW, "now:1");
    expect(calls.subscriptions.update.mock.calls[0][1]).not.toHaveProperty(
      "payment_behavior"
    );
    calls.subscriptions.retrieve.mockResolvedValue(
      subscription({ status: "trialing" })
    );
    await gateway.changeNow("sub_1", [ITEMS[0]], NOW, "now:2");
    expect(calls.subscriptions.update.mock.calls[1][1]).toMatchObject({
      proration_behavior: "none",
      items: [
        { id: "si_base", price: "price_new" },
        { id: "si_person", deleted: true },
      ],
    });
    expect(await gateway.previewChange("sub_1", ITEMS, NOW)).toEqual({
      dueCents: 0,
      taxCents: 0,
    });
  });

  it("plans the end of the period and keeps everything until then", async () => {
    calls.subscriptionSchedules.create.mockResolvedValue({
      id: "sub_sched_1",
      current_phase: { start_date: at("2027-01-01") },
      phases: [
        {
          start_date: at("2027-01-01"),
          end_date: at("2027-02-01"),
          default_tax_rates: [{ id: "txr_20" }],
          discounts: [{ discount: "di_1" }],
          items: [{ price: "price_base_10000", quantity: 1 }],
        },
      ],
    });
    calls.prices.retrieve.mockResolvedValue(price("base", 5_000, "year"));
    await gateway.changeAtPeriodEnd("sub_1", [ITEMS[0]], "later:1");
    const [, params] = calls.subscriptionSchedules.update.mock.calls[0];
    expect(params).toMatchObject({
      end_behavior: "release",
      phases: [
        {
          end_date: at("2027-02-01"),
          items: [{ price: "price_base_10000", quantity: 1 }],
        },
        {
          duration: { interval: "year", interval_count: 1 },
          items: [{ price: "price_new", quantity: 1 }],
        },
      ],
    });
    for (const phase of params.phases) {
      expect(phase).toMatchObject({
        default_tax_rates: ["txr_20"],
        discounts: [{ discount: "di_1" }],
      });
    }
  });
});

describe("errors", () => {
  it("never tell more than they should", async () => {
    calls.subscriptions.retrieve.mockRejectedValue(
      Object.assign(new Error(`Invalid API Key provided: ${KEY}`), {
        type: "StripeAuthenticationError",
        statusCode: 401,
      })
    );
    const error = await gateway.readSubscription("sub_1").catch((e) => e);
    expect(error.message).toBe("Stripe: StripeAuthenticationError 401");
    expect(JSON.stringify(error) + error.stack).not.toContain(KEY);
  });

  it("say something people can do about a refused card", async () => {
    calls.subscriptions.update.mockRejectedValue(
      Object.assign(new Error("declined"), { type: "StripeCardError" })
    );
    await expect(
      gateway.changeNow("sub_1", ITEMS, new Date(), "now:1")
    ).rejects.toBeInstanceOf(PaymentRefused);
  });

  it("are none if Stripe does not know something", async () => {
    calls.subscriptions.retrieve.mockRejectedValue(
      Object.assign(new Error("No such"), { code: "resource_missing" })
    );
    expect(await gateway.readSubscription("sub_other")).toBeNull();
  });
});

describe("messages", () => {
  const body = (object: object, type = "invoice.paid") =>
    JSON.stringify({ id: "evt_1", object: "event", type, data: { object } });
  const signed = (payload: string, more: object = {}) =>
    real.webhooks.generateTestHeaderString({
      payload,
      secret: SECRET,
      ...more,
    });

  it("count with the right signature only", async () => {
    const payload = body({
      parent: { subscription_details: { metadata: { companyId: "firma1" } } },
    });
    expect(await gateway.readEvent(payload, signed(payload))).toEqual({
      id: "evt_1",
      type: "invoice.paid",
      companyId: "firma1",
    });
    const old = Math.floor(Date.now() / 1000) - 3600;
    for (const [text, signature] of [
      [payload, null],
      [payload, "t=1,v1=falsch"],
      [`${payload} `, signed(payload)],
      [payload, signed(payload, { secret: "whsec_andere" })],
      [payload, signed(payload, { timestamp: old })],
    ] as const) {
      await expect(gateway.readEvent(text, signature)).rejects.toBeInstanceOf(
        BadSignature
      );
    }
    // Without a secret nothing is believed.
    const without = stripeGateway("test", KEY, undefined, {
      v1: calls,
      webhooks: real.webhooks,
    } as unknown as Stripe);
    await expect(
      without.readEvent(payload, signed(payload))
    ).rejects.toBeInstanceOf(BadSignature);
  });

  it("ask the customer if they do not say whose they are", async () => {
    calls.customers.retrieve.mockResolvedValue({
      metadata: { companyId: "firma1" },
    });
    const payload = body({ customer: "cus_1" });
    expect(await gateway.readEvent(payload, signed(payload))).toMatchObject({
      companyId: "firma1",
    });
    const other = body({ customer: "cus_1" }, "product.created");
    expect(await gateway.readEvent(other, signed(other))).toMatchObject({
      companyId: null,
    });
  });
});
