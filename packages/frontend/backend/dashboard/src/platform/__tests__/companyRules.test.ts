import { describe, expect, it } from "vitest";
import {
  chooseCompany,
  companyAddress,
  type CompanyRefusal,
  type CompanyState,
  inListOrder,
  isCompanyRefusal,
  isReadingMethod,
  type KnownMembership,
  normalizeHost,
  parseNewCompany,
  parseSlug,
  stateRefusal,
  type StateRules,
} from "../companyRules";

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
const FREMD = "cccccccccccccccccccccccc";
const member = (
  companyId: string,
  state: CompanyState = "active"
): KnownMembership => ({ companyId, state });
const BOTH = [member("synergie"), member(HOLZ)];

type Input = Parameters<typeof chooseCompany>[0];
const refused = { refused: "COMPANY_NOT_MEMBER" };
const chosen = (companyId: string, byAddress = false) => ({
  companyId,
  byAddress,
});

describe("which company a request is about", () => {
  const TABLE: [string, Partial<Input>, object][] = [
    ["nobody known: guest of the operator", {}, chosen("synergie")],
    ["first membership", { memberships: BOTH }, chosen("synergie")],
    ["the only membership", { memberships: [member(HOLZ)] }, chosen(HOLZ)],
    [
      "a closed company only if there is no other",
      { memberships: [member(HOLZ, "closed"), member(DACH)] },
      chosen(DACH),
    ],
    [
      "closed and the only one",
      { memberships: [member(HOLZ, "closed")] },
      chosen(HOLZ),
    ],
    // Address
    [
      "address before everything else",
      { addressCompanyId: DACH, header: HOLZ, cookie: HOLZ, memberships: BOTH },
      chosen(DACH, true),
    ],
    [
      "address of a company the person does not belong to: a guest there",
      { addressCompanyId: FREMD, memberships: BOTH },
      chosen(FREMD, true),
    ],
    // Header
    ["header", { header: HOLZ, memberships: BOTH }, chosen(HOLZ)],
    [
      "header before cookie",
      { header: "synergie", cookie: HOLZ, memberships: BOTH },
      chosen("synergie"),
    ],
    [
      "header of a company the person does not belong to",
      { header: FREMD, memberships: BOTH },
      refused,
    ],
    [
      "header after the person was taken out",
      { header: HOLZ, memberships: [member("synergie")] },
      refused,
    ],
    ["header without any membership", { header: HOLZ }, refused],
    [
      "header that is no id",
      { header: "__proto__", memberships: BOTH },
      refused,
    ],
    [
      "header naming the company that counts anyway",
      { header: "synergie", memberships: BOTH, mayChoose: false },
      chosen("synergie"),
    ],
    [
      "header while switching is off",
      { header: HOLZ, memberships: BOTH, mayChoose: false },
      refused,
    ],
    // Cookie
    ["cookie", { cookie: HOLZ, memberships: BOTH }, chosen(HOLZ)],
    [
      "cookie of a foreign company is only old",
      { cookie: FREMD, memberships: BOTH },
      chosen("synergie"),
    ],
    [
      "cookie while switching is off",
      { cookie: HOLZ, memberships: BOTH, mayChoose: false },
      chosen("synergie"),
    ],
    [
      "empty values",
      { header: "", cookie: "", memberships: BOTH },
      chosen("synergie"),
    ],
  ];

  it.each(TABLE)("%s", (_name, input, expected) => {
    expect(
      chooseCompany({ memberships: [], mayChoose: true, ...input })
    ).toEqual(expected);
  });

  it("never gives a company without address or membership", () => {
    const values = [null, "", HOLZ, FREMD, "synergie", "x", "constructor"];
    for (const header of values) {
      for (const cookie of values) {
        for (const mayChoose of [true, false]) {
          for (const memberships of [[], [member(DACH)], BOTH]) {
            const choice = chooseCompany({
              header,
              cookie,
              memberships,
              mayChoose,
            });
            if ("refused" in choice) continue;
            expect([
              ...memberships.map(({ companyId }) => companyId),
              ...(memberships.length ? [] : ["synergie"]),
            ]).toContain(choice.companyId);
          }
        }
      }
    }
  });
});

describe("what works in which state", () => {
  type Row = [
    CompanyState,
    StateRules,
    boolean,
    boolean,
    CompanyRefusal | null,
  ];
  const TABLE: Row[] = [
    // state, rules, changes, isAdmin, refusal
    ["active", {}, true, false, null],
    ["readOnly", {}, false, false, null],
    ["readOnly", {}, true, true, "COMPANY_READ_ONLY"],
    ["readOnly", { inReadOnly: true }, true, false, null],
    ["readOnly", { always: true }, true, false, null],
    ["closed", {}, false, true, "COMPANY_CLOSED"],
    ["closed", { inReadOnly: true }, true, true, "COMPANY_CLOSED"],
    ["closed", { inClosed: true }, false, true, null],
    ["closed", { inClosed: true }, false, false, "COMPANY_CLOSED"],
    ["closed", { always: true }, false, false, null],
  ];
  it.each(TABLE)(
    "%s with %o, changes %s, admin %s → %s",
    (state, rules, changes, isAdmin, expected) => {
      expect(stateRefusal(state, { changes, isAdmin }, rules)).toBe(expected);
    }
  );

  it("counts as a change what is not only reading", () => {
    expect(["GET", "HEAD", "get"].every(isReadingMethod)).toBe(true);
    expect(["POST", "PUT", "PATCH", "DELETE"].some(isReadingMethod)).toBe(
      false
    );
  });

  it("knows its own refusals and no others", () => {
    const error = (code: unknown) => ({ status: 403, data: { code } });
    expect(isCompanyRefusal(error("COMPANY_CLOSED"))).toBe(true);
    expect(
      isCompanyRefusal(error("COMPANY_CLOSED"), "COMPANY_NOT_MEMBER")
    ).toBe(false);
    for (const other of [
      null,
      undefined,
      "x",
      {},
      error("toString"),
      error(1),
    ]) {
      expect(isCompanyRefusal(other)).toBe(false);
    }
  });
});

describe("addresses", () => {
  it.each([
    ["synergie.cc", null],
    ["www.synergie.cc", null],
    ["holzbau.synergie.cc", { slug: "holzbau" }],
    ["Holzbau.Synergie.cc:443", { slug: "holzbau" }],
    ["holzbau.localhost:3000", { slug: "holzbau" }],
    ["localhost:3000", null],
    ["127.0.0.1:3000", null],
    ["webservices-git-x.vercel.app", null],
    ["kunden.holzbau.example", { domain: "kunden.holzbau.example" }],
    ["kunden.holzbau.example.", { domain: "kunden.holzbau.example" }],
    // Two levels and names that mean something else are no company.
    ["a.holzbau.synergie.cc", null],
    ["api.synergie.cc", null],
    // Looks like the operator, but is somebody else's address.
    ["synergie.cc.example.com", { domain: "synergie.cc.example.com" }],
    ["notsynergie.cc", { domain: "notsynergie.cc" }],
    ["bad host", null],
    ["[::1]:3000", null],
    ["", null],
    [null, null],
  ])("%s", (host, expected) => {
    expect(companyAddress(host)).toEqual(expected);
  });

  it("normalizes hosts", () => {
    expect(normalizeHost(" Kunden.Example.COM:8080 ")).toBe(
      "kunden.example.com"
    );
    expect(normalizeHost("a".repeat(300))).toBe("");
    expect(normalizeHost("evil.example/..")).toBe("");
  });

  it.each(["holzbau", "holz-bau", "h2o", "a".repeat(40)])(
    "takes the slug %s",
    (slug) => expect(parseSlug(slug)).toEqual({ value: slug })
  );
  it.each([
    ...["", "ab", "a".repeat(41), "holz_bau", "-holz", "holz-", "holz--bau"],
    ...[
      "xn--holz-abc",
      "müller",
      "holz bau",
      "www",
      "admin",
      "synergie",
      "api",
    ],
  ])("refuses the slug %s", (slug) => {
    expect(parseSlug(slug)).toHaveProperty("error");
  });
});

describe("creating a company", () => {
  const input = {
    name: "  Holzbau   Muster ",
    kind: "subcontractor",
    slug: "Holzbau",
    adminEmail: " Anna@Example.com ",
  };
  it("checks and cleans what was typed", () => {
    expect(parseNewCompany(input)).toEqual({
      value: {
        name: "Holzbau Muster",
        kind: "subcontractor",
        slug: "holzbau",
        adminEmail: "anna@example.com",
      },
    });
  });
  it.each([
    ["name", { name: " " }],
    ["name", { name: "x".repeat(121) }],
    ["kind", { kind: "operator" }],
    ["kind", { kind: "constructor" }],
    ["slug", { slug: "synergie" }],
    ["adminEmail", { adminEmail: "anna" }],
  ])("says what is wrong with %s", (field, change) => {
    const result = parseNewCompany({ ...input, ...change });
    expect(Object.keys((result as any).errors)).toEqual([field]);
  });
  it("names every field without input", () => {
    for (const body of [null, [], "x", {}]) {
      const result = parseNewCompany(body) as { errors: object };
      expect(Object.keys(result.errors)).toHaveLength(4);
    }
  });
});

it("lists the operator first, then by name", () => {
  const list = inListOrder([
    { id: "2", name: "Zaun" },
    { id: "synergie", name: "SYNERGIE" },
    { id: "1", name: "Älter" },
  ]);
  expect(list.map(({ name }) => name)).toEqual(["SYNERGIE", "Älter", "Zaun"]);
});
