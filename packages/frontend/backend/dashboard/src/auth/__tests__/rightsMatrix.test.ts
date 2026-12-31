import { describe, expect, it } from "vitest";
import {
  type CompanySummary,
  OPERATOR_COMPANY,
} from "../../platform/companyRules";
import {
  AccessContext,
  canBookSubmit,
  canCreateProjects,
  canEditStepTasks,
  canCreateSteps,
  canManageOffers,
  canManageOrder,
  canManageSubmitMembers,
  canReadAllSubmitContent,
  canReadSubmit,
  canRelease,
  canSearchUsers,
  canSeePrices,
  canSeeStepTasks,
  canViewMontageCalendar,
  canWriteSubmit,
  ContentAccessShape,
  deriveAccess,
  getSubmitUpdateRights,
  isOperatorAdmin,
  isSubmitOwner,
  mayBeAssignee,
  orderRole,
  SubmitAccessShape,
} from "../access";
import { applyRightsTemplate, RIGHTS_TEMPLATES } from "../rightsTemplates";

/**
 * Who may do what: every role against every action. The four templates of
 * the user management, single rights, and the people without any right.
 */

const CUSTOMER_EMAIL = "kunde@example.com";

const person = (
  accessRights: readonly string[],
  over: {
    id?: string;
    montageTeamId?: string;
    company?: CompanySummary;
  } = {}
): AccessContext =>
  deriveAccess({
    company: over.company ?? OPERATOR_COMPANY,
    userId: `clerk_${over.id ?? "someone"}`,
    dbUserId: over.id ?? "someone",
    accessRights: [...accessRights],
    montageTeamId: over.montageTeamId ?? null,
  });

/** The Anfrage everyone below looks at. */
const SUBMIT: SubmitAccessShape = {
  emailAddress: CUSTOMER_EMAIL,
  members: [
    { userUid: "subfirma", rights: ["read", "write"] },
    { userUid: "leser", rights: ["read"] },
  ],
};

/** A step the whole project sees; the customer takes part in it too. */
const STEP: ContentAccessShape = {
  visibility: "public",
  members: [
    { userUid: "subfirma", rights: ["read"] },
    { userUid: "kunde", rights: ["read", "edit"] },
  ],
};

const ROLES = {
  Geschäftsführung: person(RIGHTS_TEMPLATES.management.rights),
  Büro: person(RIGHTS_TEMPLATES.office.rights),
  "Büro mit Freigabe": person([
    ...RIGHTS_TEMPLATES.office.rights,
    "offer:release",
  ]),
  "nur Angebote": person(["offer:*"]),
  "nur Freigabe": person(["offer:release"]),
  "nur Anfragen lesen": person(["all:submits"]),
  "nur Kalender": person(["montage:*"]),
  Monteur: person(RIGHTS_TEMPLATES.installer.rights, {
    montageTeamId: "team",
  }),
  "Subfirma im Projekt": person(RIGHTS_TEMPLATES.subcontractor.rights, {
    id: "subfirma",
  }),
  "Gast, der nur liest": person([], { id: "leser" }),
  Kunde: person([], { id: "kunde" }),
  "Fremder mit Konto": person([], { id: "fremd" }),
} as const;
type Role = keyof typeof ROLES;

const emailsOf = (role: Role) => async () =>
  role === "Kunde" ? [CUSTOMER_EMAIL] : [`${ROLES[role].dbUserId}@example.com`];

type Check = (ctx: AccessContext, role: Role) => boolean | Promise<boolean>;

const ACTIONS: Record<string, { check: Check; allowed: Role[] }> = {
  "Einstellungen und Rechte ändern": {
    check: (ctx) => ctx.isAdmin,
    allowed: ["Geschäftsführung"],
  },
  "Einkaufspreise und Aufschläge sehen": {
    check: canSeePrices,
    allowed: [
      "Geschäftsführung",
      "Büro",
      "Büro mit Freigabe",
      "nur Angebote",
      "nur Freigabe",
    ],
  },
  "Angebote und Preise bearbeiten": {
    check: canManageOffers,
    allowed: ["Geschäftsführung", "Büro", "Büro mit Freigabe", "nur Angebote"],
  },
  freigeben: {
    check: canRelease,
    allowed: ["Geschäftsführung", "Büro mit Freigabe", "nur Freigabe"],
  },
  "Personen suchen": {
    check: canSearchUsers,
    allowed: [
      "Geschäftsführung",
      "Büro",
      "Büro mit Freigabe",
      "nur Anfragen lesen",
    ],
  },
  "Anfrage anlegen": {
    check: canCreateProjects,
    allowed: ["Geschäftsführung", "Büro", "Büro mit Freigabe"],
  },
  "Montagekalender sehen": {
    check: canViewMontageCalendar,
    allowed: [
      "Geschäftsführung",
      "Büro",
      "Büro mit Freigabe",
      "nur Kalender",
      "Monteur",
    ],
  },
  "Montagekalender verwalten": {
    check: (ctx) => ctx.isMontageAdmin,
    allowed: ["Geschäftsführung", "Büro", "Büro mit Freigabe", "nur Kalender"],
  },
  "Anfrage öffnen": {
    check: (ctx, role) => canReadSubmit(ctx, SUBMIT, emailsOf(role)),
    allowed: [
      "Geschäftsführung",
      "Büro",
      "Büro mit Freigabe",
      "nur Anfragen lesen",
      "nur Kalender",
      "Subfirma im Projekt",
      "Gast, der nur liest",
      "Kunde",
    ],
  },
  "alle Schritte sehen, auch nicht freigegebene": {
    check: (ctx) => canReadAllSubmitContent(ctx, "steps"),
    allowed: [
      "Geschäftsführung",
      "Büro",
      "Büro mit Freigabe",
      "nur Anfragen lesen",
    ],
  },
  // The office writes where it takes part ("Personen"); only admins everywhere.
  "in der Anfrage schreiben": {
    check: (ctx, role) => canWriteSubmit(ctx, SUBMIT, "steps", emailsOf(role)),
    allowed: ["Geschäftsführung", "Subfirma im Projekt", "Kunde"],
  },
  "Aufgaben, Frist und Zuständige sehen und abhaken": {
    check: async (ctx, role) =>
      canSeeStepTasks(ctx, STEP, await isSubmitOwner(SUBMIT, emailsOf(role))),
    allowed: [
      "Geschäftsführung",
      "Büro",
      "Büro mit Freigabe",
      "nur Anfragen lesen",
      "Subfirma im Projekt",
    ],
  },
  "Aufgaben schreiben, Frist setzen": {
    check: async (ctx, role) =>
      canEditStepTasks(ctx, STEP, await isSubmitOwner(SUBMIT, emailsOf(role))),
    allowed: ["Geschäftsführung"],
  },
  "Material, Unterlagen und Abschlussmappe bearbeiten": {
    check: (ctx) => canManageOrder(ctx, SUBMIT),
    allowed: ["Geschäftsführung"],
  },
  "Schritte anlegen": {
    check: async (ctx, role) =>
      canCreateSteps(ctx, SUBMIT, await isSubmitOwner(SUBMIT, emailsOf(role))),
    allowed: ["Geschäftsführung", "Subfirma im Projekt"],
  },
  "Stand der Anfrage ändern": {
    check: async (ctx, role) =>
      getSubmitUpdateRights(
        ctx,
        SUBMIT,
        await isSubmitOwner(SUBMIT, emailsOf(role))
      ).status,
    allowed: ["Geschäftsführung", "Büro", "Büro mit Freigabe"],
  },
  "Personen in der Anfrage verwalten": {
    check: (ctx) => canManageSubmitMembers(ctx, SUBMIT),
    allowed: ["Geschäftsführung"],
  },
  "Montagetermin buchen": {
    check: (ctx, role) => canBookSubmit(ctx, SUBMIT, emailsOf(role)),
    allowed: [
      "Geschäftsführung",
      "Büro",
      "Büro mit Freigabe",
      "nur Kalender",
      "Kunde",
    ],
  },
};

const TABLE = Object.entries(ACTIONS).flatMap(([action, { check, allowed }]) =>
  (Object.keys(ROLES) as Role[]).map((role) => ({
    role,
    action,
    check,
    may: allowed.includes(role),
  }))
);

describe("rights matrix", () => {
  it.each(TABLE)("$role: $action → $may", async ({ role, check, may }) => {
    expect(await check(ROLES[role], role)).toBe(may);
  });
});

describe("several companies", () => {
  const holz: CompanySummary = {
    id: "a".repeat(24),
    name: "Holz Muster",
    kind: "business",
    state: "active",
  };

  it.each(TABLE)(
    "in its own company $role: $action → $may",
    async ({ role, check, may }) => {
      const { accessRights, dbUserId, montageTeamId } = ROLES[role];
      const ctx = person(accessRights, {
        id: dbUserId,
        montageTeamId: montageTeamId ?? undefined,
        company: holz,
      });
      expect(await check(ctx, role)).toBe(may);
    }
  );

  it("only admins of the operator look after the platform", () => {
    for (const role of Object.keys(ROLES) as Role[]) {
      const isAdmin = role === "Geschäftsführung";
      expect(isOperatorAdmin(ROLES[role]), role).toBe(isAdmin);
      const elsewhere = person(ROLES[role].accessRights, { company: holz });
      expect(elsewhere.isOperator, role).toBe(false);
      expect(isOperatorAdmin(elsewhere), role).toBe(false);
    }
  });

  it("an admin is at most a guest in another company", async () => {
    // What `membershipHere` leaves of the rights there: nothing.
    const guest = person([], { company: OPERATOR_COMPANY, id: "fremd" });
    for (const [action, { check }] of Object.entries(ACTIONS)) {
      expect(await check(guest, "Fremder mit Konto"), action).toBe(false);
    }
  });
});

describe("orders", () => {
  it("office staff write where they take part", () => {
    const office = person(RIGHTS_TEMPLATES.office.rights, { id: "buero" });
    const member = (rights: string[]) => ({
      members: [{ userUid: "buero", rights }],
    });
    expect(canManageOrder(office, member(["read", "write"]))).toBe(true);
    expect(canManageOrder(office, member(["read"]))).toBe(false);
  });

  it("knows the side somebody is on", () => {
    expect(orderRole(ROLES["Büro"], true)).toBe("office");
    expect(orderRole(ROLES["nur Kalender"], false)).toBe("office");
    expect(orderRole(ROLES["Kunde"], true)).toBe("customer");
    expect(orderRole(ROLES["Monteur"], false)).toBe("crew");
    expect(orderRole(ROLES["Subfirma im Projekt"], false)).toBe("guest");
  });

  it("the customer cannot be responsible for a step", () => {
    const may = (id: string, accessRights: string[] = []) =>
      mayBeAssignee({ id, accessRights }, STEP, "kunde");
    expect(may("subfirma")).toBe(true);
    expect(may("kunde")).toBe(false);
    expect(may("fremd")).toBe(false);
    expect(may("fremd", ["all:submits"])).toBe(true);
  });
});

describe("applyRightsTemplate", () => {
  it("ticks what the template says and says what changes", () => {
    expect(applyRightsTemplate(["all:*", "all:chats"], "office")).toEqual({
      rights: [
        "all:chats",
        "all:submits",
        "all:status",
        "submit:*",
        "montage:*",
        "offer:*",
      ],
      added: [
        "Alle Anfragen lesen",
        "Anfrage-Status ändern",
        "Projekte anlegen",
        "Montagekalender verwalten",
        "Angebote und Preise",
      ],
      removed: ["Administrator (alles)"],
    });
  });

  it("takes everything away for Monteur and Subfirma", () => {
    for (const key of ["installer", "subcontractor"] as const) {
      expect(applyRightsTemplate(["offer:*"], key)).toEqual({
        rights: [],
        added: [],
        removed: ["Angebote und Preise"],
      });
    }
  });

  it("changes nothing the second time", () => {
    const { rights } = applyRightsTemplate([], "management");
    expect(applyRightsTemplate(rights, "management")).toEqual({
      rights: ["all:*"],
      added: [],
      removed: [],
    });
  });
});
