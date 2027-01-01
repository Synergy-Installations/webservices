import { describe, expect, it } from "vitest";
import { OPERATOR_COMPANY } from "../companyRules";
import { deriveAccess } from "../../auth/access";
import {
  FEATURE_GROUPS,
  FEATURE_KEYS,
  featureChanges,
  featureDefinition,
  featuresFor,
  isFeatureKey,
  isPlatformFeature,
  parseFeatureGroup,
  resolveFeatures,
  whyOff,
  withPlatformFeatures,
} from "../features";

/** Other parts of the platform rely on these names. */
const AGREED_KEYS = [
  ...["offers", "offerAiDraft", "offerAcceptOnline", "dealers"],
  ...["materialRequests", "stepTasks", "taskReminders", "customerStepMail"],
  ...["materialList", "extraServices", "workDocuments", "workDocumentAiDraft"],
  ...["handoverFolder", "stepTemplateEditor", "customerSelfBooking"],
  ...["bookingMails", "bookingHold", "teamConfirmation", "equipment"],
  ...["complexityDuration", "messagePasteDraft", "unreadMessages"],
  ...["messageDelete", "projectClosing", "invoiceDrafts", "evaluation"],
  ...["weeklyCheck", "failureReport", "pvConfigurator", "adviser"],
  ...["adviserHeatPump", "adviserStorage", "adviserRenovation"],
  ...["adviserTariff", "fundingInfo", "releaseSecondPerson", "aiLimit"],
  ...["websiteAssistant", "dashboardAssistant", "dashboardAssistantCrew"],
  ...["dashboardAssistantCustomers", "dashboardAssistantPartners"],
  ...["assistantOfficeReads", "keepQuestionnaireFiles"],
  ...["appSignIn", "appPush"],
  ...["companies", "companyAddresses", "supportAccess"],
  "companyDashboardDomains",
  ...[
    "menuEditor",
    "ownFields",
    "ownRoles",
    "mailTexts",
    "services",
    "automations",
    "processes",
    "processAssistant",
    "processWebhooks",
  ],
  ...["settingsHistory", "assistantKnowledge"],
  ...["subscriptions"],
  ...["questionnaires", "questionnaireEmbed", "ownPvConfigurators"],
  ...["companySignUp", "singleSignOn", "guestCompanies", "settlements"],
  ...["customerView", "customerProgress", "businessCustomers"],
  ...["customerRequests", "requestPhotoCheck"],
  ...["personalProfile", "personalCalendar"],
  ...["contacts", "todayPage", "tour", "globalSearch", "allTasks", "fileLog"],
  ...["notificationCenter", "signatures", "invoiceMails", "paymentTracking"],
  ...["dataImport", "dataImportReading"],
  "operations",
  ...["legalDocuments"],
  ...[
    "dataExport",
    "companyClosing",
    "accountDeletion",
    "helpPages",
    "helpRequests",
    "news",
    "pricingPage",
  ],
];

/** What the website and the dashboard could do before there were switches. */
const EXISTED_BEFORE = [
  "customerSelfBooking",
  "bookingMails",
  "messagePasteDraft",
  "pvConfigurator",
];

describe("the list of functions", () => {
  it("has the agreed names, each in one group", () => {
    expect([...FEATURE_KEYS].sort()).toEqual([...AGREED_KEYS].sort());
    const grouped = FEATURE_GROUPS.flatMap((group) => [...group.features]);
    expect([...grouped].sort()).toEqual([...AGREED_KEYS].sort());
  });

  it("starts with what existed and nothing else", () => {
    const on = FEATURE_KEYS.filter((key) => featureDefinition(key).startsOn);
    // The limit only protects from costs.
    expect([...on].sort()).toEqual([...EXISTED_BEFORE, "aiLimit"].sort());
  });

  it("needs only functions that exist and never itself", () => {
    for (const key of FEATURE_KEYS) {
      const { requires } = featureDefinition(key);
      if (!requires) continue;
      expect(isFeatureKey(requires)).toBe(true);
      expect(requires).not.toBe(key);
    }
  });

  it("has standards that pass its own checks", () => {
    const standard = resolveFeatures(null);
    for (const { key: group, features } of FEATURE_GROUPS) {
      const sent = Object.fromEntries(
        features.map((key) => [
          key,
          { on: standard[key].on, config: standard[key].config },
        ])
      );
      expect(parseFeatureGroup({ group, features: sent })).toMatchObject({
        group,
      });
    }
  });
});

describe("resolveFeatures", () => {
  it.each([[null], [undefined], ["text"], [[1, 2]], [{}]])(
    "takes the standard for %j",
    (stored) => {
      const states = resolveFeatures(stored);
      expect(states.offerAiDraft).toEqual({
        on: false,
        active: false,
        config: {},
      });
      expect(states.bookingHold.config).toEqual({
        holdDays: 7,
        reminderDaysBefore: 2,
      });
    }
  );

  it("ignores unknown functions and outdated values", () => {
    const states = resolveFeatures({
      goneFunction: { on: true },
      offers: { on: "yes" },
      dealers: null,
      equipment: { on: true, config: "text" },
      bookingHold: {
        on: true,
        config: { holdDays: "7", reminderDaysBefore: 500, goneField: 1 },
      },
    });
    expect(states).not.toHaveProperty("goneFunction");
    expect(states.offers.on).toBe(false);
    expect(states.dealers.on).toBe(false);
    expect(states.equipment.active).toBe(true);
    // Text is no number: standard. Above the limit: the limit.
    expect(states.bookingHold.config).toEqual({
      holdDays: 7,
      reminderDaysBefore: 30,
    });
  });

  it("counts a function only if what it needs is on too", () => {
    const alone = resolveFeatures({ offerAiDraft: { on: true } });
    expect(alone.offerAiDraft).toMatchObject({ on: true, active: false });
    const both = resolveFeatures({
      offers: { on: true },
      offerAiDraft: { on: true },
    });
    expect(both.offerAiDraft.active).toBe(true);
  });
});

describe("the assistant", () => {
  it("is for nobody else unless the office has it", () => {
    const others = {
      dashboardAssistantCrew: { on: true },
      dashboardAssistantCustomers: { on: true },
      dashboardAssistantPartners: { on: true },
    };
    const without = resolveFeatures(others);
    expect(without.dashboardAssistantCrew.active).toBe(false);
    expect(without.dashboardAssistantCustomers.active).toBe(false);
    expect(without.dashboardAssistantPartners.active).toBe(false);
    const states = resolveFeatures({
      ...others,
      dashboardAssistant: { on: true },
    });
    expect(states.dashboardAssistantCustomers.active).toBe(true);
  });
});

describe("withPlatformFeatures", () => {
  const platform = resolveFeatures({
    companies: { on: true },
    subscriptions: { on: true },
    dealers: { on: true },
  });

  it("the operator decides about the platform, the company about the rest", () => {
    const own = resolveFeatures({ offers: { on: true } });
    const states = withPlatformFeatures(own, platform);
    expect(states.subscriptions.active).toBe(true);
    expect(states.offers.active).toBe(true);
    expect(states.dealers.active).toBe(false);
    // Nothing of it stays in the company's own switches.
    expect(own.subscriptions.active).toBe(false);
  });

  it("a company cannot switch the platform on for itself", () => {
    const own = resolveFeatures({
      companies: { on: true },
      companySignUp: { on: true },
    });
    const states = withPlatformFeatures(own, resolveFeatures(null));
    expect(states.companies.active).toBe(false);
    expect(states.companySignUp.active).toBe(false);
  });
});

describe("featuresFor", () => {
  const everything = resolveFeatures(
    Object.fromEntries(FEATURE_KEYS.map((key) => [key, { on: true }]))
  );
  const known = (over: Partial<Parameters<typeof deriveAccess>[0]>) =>
    Object.keys(
      featuresFor(
        deriveAccess({
          userId: "user_1",
          dbUserId: "db1",
          company: OPERATOR_COMPANY,
          ...over,
        }),
        everything
      )
    );

  it("tells customers and Subfirmen only what is meant for them", () => {
    const keys = known({});
    expect(keys).toContain("offerAcceptOnline");
    expect(keys).toContain("customerSelfBooking");
    for (const key of [
      "offerAiDraft",
      "dealers",
      "evaluation",
      "workDocuments",
    ]) {
      expect(keys).not.toContain(key);
    }
  });

  it("tells Monteure about their work, not about prices", () => {
    const keys = known({ montageTeamId: "team" });
    expect(keys).toContain("workDocuments");
    expect(keys).toContain("materialList");
    for (const key of [
      "offerAiDraft",
      "dealers",
      "evaluation",
      "invoiceDrafts",
    ]) {
      expect(keys).not.toContain(key);
    }
  });

  it.each([
    ["all:*"],
    ["all:submits"],
    ["submit:*"],
    ["montage:*"],
    ["offer:*"],
  ])("tells the office (%s) everything", (right) => {
    expect(known({ accessRights: [right] }).sort()).toEqual(
      [...FEATURE_KEYS].sort()
    );
  });

  it("leaves out what is off", () => {
    const ctx = deriveAccess({
      company: OPERATOR_COMPANY,
      userId: "user_1",
      dbUserId: "db1",
      accessRights: ["all:*"],
    });
    const features = featuresFor(ctx, resolveFeatures(null));
    expect(features).not.toHaveProperty("offers");
    expect(features).toHaveProperty("bookingMails");
  });
});

describe("parseFeatureGroup", () => {
  const hold = (config: unknown, on: unknown = true) =>
    parseFeatureGroup({
      group: "calendar",
      features: { bookingHold: { on, config } },
    });

  it("reads typed numbers", () => {
    expect(hold({ holdDays: " 10 ", reminderDaysBefore: 3 })).toEqual({
      group: "calendar",
      values: {
        bookingHold: {
          on: true,
          config: { holdDays: 10, reminderDaysBefore: 3 },
        },
      },
    });
  });

  it.each([["0"], ["61"], ["2,5"], ["zehn"], [""], [null], [undefined]])(
    "refuses %j as number of days",
    (holdDays) => {
      expect(hold({ holdDays, reminderDaysBefore: 0 })).toEqual({
        errors: {
          "bookingHold.holdDays":
            "Bitte eine ganze Zahl von 1 bis 60 eintragen.",
        },
      });
    }
  );

  it("checks values against each other", () => {
    expect(hold({ holdDays: 3, reminderDaysBefore: 3 })).toEqual({
      errors: {
        bookingHold: "Die Erinnerung muss kürzer sein als die Reservierung.",
      },
    });
  });

  it("refuses other groups, unknown functions and missing switches", () => {
    for (const body of [
      null,
      { group: "nothing", features: {} },
      { group: "calendar" },
      { group: "calendar", features: { offers: { on: true } } },
      { group: "calendar", features: { constructor: { on: true } } },
      { group: "calendar", features: { equipment: { on: "true" } } },
    ]) {
      expect(parseFeatureGroup(body)).toHaveProperty("errors");
    }
  });
});

describe("featureChanges", () => {
  it("names only what changed", () => {
    const before = resolveFeatures(null);
    expect(
      featureChanges(before, {
        bookingHold: {
          on: true,
          config: { holdDays: 7, reminderDaysBefore: 1 },
        },
        equipment: { on: false, config: {} },
      })
    ).toEqual({
      changed: ["bookingHold"],
      changes: [
        { key: "Termin reservieren", before: false, after: true },
        { key: "Termin reservieren: Erinnern", before: 2, after: 1 },
      ],
    });
  });
});

describe("the layers of a function", () => {
  const standards = {
    offers: { on: true, config: {}, locked: false },
    bookingMails: { on: false, config: {}, locked: true },
    stepTasks: { on: true, config: {}, locked: true },
    bookingHold: { on: true, config: { holdDays: 14 }, locked: false },
  };

  it("start with the standard of the operator, until the company chooses", () => {
    const fresh = resolveFeatures(null, { standards });
    expect(fresh.offers).toMatchObject({ on: true, active: true });
    expect(fresh.bookingHold.config.holdDays).toBe(14);
    const chosen = resolveFeatures(
      {
        offers: { on: false },
        bookingHold: { on: true, config: { holdDays: 3 } },
      },
      { standards }
    );
    expect(chosen.offers.on).toBe(false);
    expect(whyOff("offers", chosen)).toBe("Ausgeschaltet.");
    expect(chosen.bookingHold.config.holdDays).toBe(3);
  });

  it("what the operator locked stays, whatever the company stored", () => {
    const states = resolveFeatures(
      { bookingMails: { on: true }, stepTasks: { on: false } },
      { standards }
    );
    expect(states.bookingMails).toMatchObject({
      active: false,
      blocked: "operator",
    });
    expect(whyOff("bookingMails", states)).toBe("Vom Betreiber gesperrt.");
    expect(states.stepTasks).toMatchObject({
      active: true,
      blocked: "operator",
    });
    expect(whyOff("stepTasks", states)).toBeNull();
  });

  it("the subscription goes above the switch, and says so", () => {
    const states = resolveFeatures(
      {
        offers: { on: true },
        offerAiDraft: { on: true },
        dealers: { on: true },
      },
      { plan: ["offerAiDraft"] }
    );
    expect(states.offers).toMatchObject({
      on: true,
      active: false,
      blocked: "plan",
    });
    expect(whyOff("offers", states)).toBe("Nicht in Ihrem Abo enthalten.");
    // It is in the subscription, but what it needs is not.
    expect(states.offerAiDraft.active).toBe(false);
    expect(whyOff("offerAiDraft", states)).toBe(
      "Wirkt erst, wenn auch „Angebote“ eingeschaltet ist."
    );
  });

  it("no subscription takes away what protects, or decides about the platform", () => {
    const states = resolveFeatures(null, { plan: [] });
    expect(states.aiLimit.active).toBe(true);
    expect(states.releaseSecondPerson.blocked).toBeUndefined();
    expect(states.companies.blocked).toBeUndefined();
  });

  it("knows what depends on the operator alone", () => {
    expect(isPlatformFeature("subscriptions")).toBe(true);
    expect(isPlatformFeature("offers")).toBe(false);
  });

  it("hides a function from a role, never from administrators", () => {
    const states = (menuEditor: boolean) =>
      resolveFeatures({
        menuEditor: { on: menuEditor },
        stepTasks: { on: true, hiddenFor: ["crew", "role:bau", "nobody"] },
      });
    const person = (over: object) =>
      deriveAccess({
        userId: "user_1",
        dbUserId: "db1",
        company: OPERATOR_COMPANY,
        ...over,
      });
    const crew = person({ montageTeamId: "team" });
    const known = (ctx: object, on = true) =>
      "stepTasks" in featuresFor(ctx as typeof crew, states(on));
    expect(known(crew)).toBe(false);
    // „Menü und Startseite anpassen“ is off: as before.
    expect(known(crew, false)).toBe(true);
    expect(known({ ...crew, roleId: "bau" })).toBe(false);
    expect(known({ ...crew, roleId: "plan" })).toBe(true);
    expect(known(person({ accessRights: ["all:submits"] }))).toBe(true);
    expect(
      known({ ...person({ accessRights: ["all:*"] }), roleId: "bau" })
    ).toBe(true);
  });
});
