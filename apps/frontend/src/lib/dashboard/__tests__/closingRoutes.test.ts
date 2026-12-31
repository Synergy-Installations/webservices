import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const SUBMIT = "0123456789abcdef01234567";
const INVOICE = "222222222222222222222222";

const { state } = vi.hoisted(() => ({
  state: {
    rights: [] as string[],
    isOn: true,
    openedFor: [] as unknown[],
    invoice: { number: null } as any,
  },
}));
const ctx = () => ({
  userId: "user_1",
  dbUserId: "a".repeat(24),
  accessRights: state.rights,
});

vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("./operatorRoutes")).operatorRoutes()
);
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => {},
}));
vi.mock("../../../app/[locale]/api/dashboard/_auth", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  requireUser: async () => ({ ctx: ctx() }),
  getClerkEmailAddresses: async () => [],
}));
vi.mock("../../../app/[locale]/api/dashboard/_features", () => ({
  requireFeature: async () =>
    state.isOn ? null : new Response(null, { status: 403 }),
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/featureStore",
  () => ({
    isFeatureOn: async () => state.isOn,
    loadFeatures: async () =>
      new Proxy({}, { get: () => ({ active: state.isOn }) }),
  })
);
vi.mock("../../../app/[locale]/api/dashboard/_order", () => ({
  NO_ORDER_RIGHT: "Nein",
  openOrder: async (_req: unknown, submitId: string, ...rest: unknown[]) => {
    state.openedFor = rest;
    return { ctx: ctx(), submitId, mayManage: false };
  },
}));
vi.mock("../../../app/[locale]/api/dashboard/_audit", () => ({}));
vi.mock("../../../app/[locale]/api/dashboard/_stepView", () => ({
  namesOf: async () => new Map(),
}));
vi.mock("../../../app/[locale]/api/dashboard/_submitWrite", () => ({
  failed: () => new Response(null, { status: 500 }),
  forbidden: () => new Response(null, { status: 403 }),
  badRequest: () => new Response(null, { status: 400 }),
  readJsonBody: async () => ({}),
}));
vi.mock("../../../app/[locale]/api/dashboard/_submitFiles", () => ({}));
vi.mock("@com.synergy/frontend-backend-dashboard/closing/closingStore", () => ({
  ClosingError: class extends Error {},
  readClosing: async () => ({ entries: [], decisions: [], revision: 0 }),
  addClosingEntry: async () => {
    throw new Error("must not be reached");
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/portal/jobMoneyStore", () => ({
  loadJobMoney: async () => [],
}));
vi.mock("@com.synergy/frontend-backend-dashboard/closing/closingData", () => ({
  loadClosingFacts: async () => ({
    tasks: { total: 0, open: 0, withoutPhoto: 0 },
    extraServices: {
      total: 0,
      unchecked: 0,
      withoutPrice: 0,
      waitingForCustomer: 0,
    },
    isReportReleased: false,
    isHandoverReleased: false,
  }),
  loadComparison: async () => ({ offer: null, rows: [], work: {} }),
  loadPostCalculation: async () => null,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/closing/invoiceStore", () => ({
  findInvoice: async () => state.invoice,
  invoicesOfSubmit: async () => [],
}));
vi.mock("@com.synergy/frontend-backend-dashboard/closing/projects", () => ({
  loadProjects: async () => [],
}));
vi.mock("@com.synergy/frontend-backend-dashboard/closing/teamDays", () => ({
  loadTeamDays: async () => [],
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/closing/evaluationData",
  () => ({
    loadBilled: async () => [],
    loadPaid: async () => [],
    loadStays: async () => [],
    loadTeamHours: async () => [],
  })
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/closing/weeklyCheckRun",
  () => ({ loadWeeklyCheck: async () => ({ open: [], hidden: [] }) })
);
vi.mock("@com.synergy/frontend-backend-dashboard/offers/offerStore", () => ({
  acceptedOffer: async () => null,
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/companyStore",
  () => ({ loadCompany: async () => ({}) })
);

import {
  GET as closing,
  POST as close,
} from "../../../app/[locale]/api/dashboard/submits/[id]/closing/route";
import { GET as exportInvoice } from "../../../app/[locale]/api/dashboard/submits/[id]/invoices/[invoiceId]/export/route";
import { openInvoices } from "../../../app/[locale]/api/dashboard/submits/[id]/invoices/_invoices";
import { GET as evaluation } from "../../../app/[locale]/api/dashboard/evaluation/route";
import { GET as weeklyCheck } from "../../../app/[locale]/api/dashboard/weekly-check/route";

const request = (query = "") =>
  ({
    nextUrl: new URL(`https://www.example.com/${query}`),
  }) as unknown as NextRequest;
const params = { id: SUBMIT, invoiceId: INVOICE };

const MANAGES = ["offer:*"];
const RELEASES = ["offer:release"];
const CREATES = ["submit:*"];

beforeEach(() => {
  state.rights = MANAGES;
  state.isOn = true;
  state.invoice = { number: null, release: { state: "draft" } };
});

describe("„Abschluss“", () => {
  it("is for the office, and shows prices only with the right", async () => {
    const pricesFor = async (rights: string[]) => {
      state.rights = rights;
      const { data } = await (await closing(request(), { params })).json();
      return data.prices;
    };
    expect(await pricesFor(MANAGES)).not.toBeNull();
    expect(await pricesFor(CREATES)).toBeNull();
    expect(state.openedFor.slice(0, 2)).toEqual(["projectClosing", ["office"]]);
  });

  it("closes only for who manages the Anfrage", async () => {
    expect((await close(request(), { params })).status).toBe(403);
  });
});

describe("invoices", () => {
  it.each([
    [CREATES, { read: false, write: false, release: false }],
    [RELEASES, { read: true, write: false, release: true }],
    [MANAGES, { read: true, write: true, release: false }],
  ] as const)("rights %j", async (rights, expected) => {
    state.rights = [...rights];
    for (const right of ["read", "write", "release"] as const) {
      const gate = await openInvoices(request(), SUBMIT, right);
      expect("error" in gate, right).toBe(!expected[right]);
    }
  });

  it("give nothing out before the release", async () => {
    const answer = await exportInvoice(request("?format=csv"), { params });
    expect(answer.status).toBe(400);
  });
});

describe("the pages of the menu", () => {
  const RANGE = "?from=2027-01-01&to=2027-01-31";

  it("„Auswertung“ needs „Angebote und Preise“", async () => {
    expect((await evaluation(request(RANGE))).status).toBe(200);
    expect((await evaluation(request("?from=x"))).status).toBe(400);
    state.rights = RELEASES;
    expect((await evaluation(request(RANGE))).status).toBe(403);
  });

  it("„Prüfliste“ is for the office", async () => {
    state.rights = CREATES;
    expect((await weeklyCheck(request())).status).toBe(200);
    state.rights = [];
    expect((await weeklyCheck(request())).status).toBe(403);
  });

  it("both are closed while switched off", async () => {
    state.isOn = false;
    expect((await evaluation(request(RANGE))).status).toBe(403);
    expect((await weeklyCheck(request())).status).toBe(403);
  });
});
