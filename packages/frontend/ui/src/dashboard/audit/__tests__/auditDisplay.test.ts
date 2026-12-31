import { describe, it, expect } from "vitest";
import { AUDIT_ENTITY_TYPES } from "@com.synergy/frontend-backend-dashboard/audit";
import {
  auditAuthor,
  auditEntryHref,
  AuditEntryView,
  AuditRefs,
  describeChange,
  describeEntry,
  entityChoices,
  formatAuditDate,
  formatAuditValue,
  personName,
} from "../auditDisplay";

const USER = "64b7f0c2a1b2c3d4e5f60718";
const UNKNOWN = "64b7f0c2a1b2c3d4e5f60719";
const TEAM = "64b7f0c2a1b2c3d4e5f6071b";

const refs: AuditRefs = {
  users: {
    [USER]: {
      firstName: "Maria",
      lastName: "Muster",
      emailAddress: "maria@example.com",
    },
    mailOnly: { firstName: null, lastName: " ", emailAddress: "nur@mail.at" },
  },
  teams: { [TEAM]: { name: "Team Süd" } },
};

const entry = (overrides: Partial<AuditEntryView> = {}): AuditEntryView => ({
  _id: "1",
  actor: { userId: "user_1", dbUserId: USER },
  entityType: "submit",
  entityId: UNKNOWN,
  submitId: UNKNOWN,
  action: "update",
  changes: [],
  createdAt: "2026-12-09T10:00:00.000Z",
  expiresAt: null,
  ...overrides,
});

describe("personName", () => {
  it("prefers the name, then the e-mail address, then a short id", () => {
    expect(personName(USER, refs)).toBe("Maria Muster");
    expect(personName("mailOnly", refs)).toBe("nur@mail.at");
    expect(personName(UNKNOWN, refs)).toBe("Gelöschtes Konto (…f60719)");
    expect(personName("auth:user_old", refs)).toBe("Konto user_old");
    expect(personName(null, refs)).toBe("Unbekannt");
  });
});

describe("auditAuthor", () => {
  it("says when somebody confirmed a card of the assistant", () => {
    const entry = { actor: { userId: "a", dbUserId: USER } } as AuditEntryView;
    expect(auditAuthor(entry, refs)).toBe("Maria Muster");
    expect(auditAuthor({ ...entry, via: "assistant" }, refs)).toBe(
      "Maria Muster, über den Assistenten"
    );
  });
});

describe("formatAuditValue", () => {
  it("shows status, visibility and e-mail address", () => {
    expect(
      formatAuditValue("status", { code: "new", message: "Eingegangen" }, refs)
    ).toBe("Eingegangen (new)");
    expect(
      formatAuditValue("status", { code: "new", message: "new" }, refs)
    ).toBe("new");
    expect(formatAuditValue("status", null, refs)).toBe("kein Status");
    expect(formatAuditValue("visibility", "public", refs)).toBe("öffentlich");
    expect(formatAuditValue("visibility", "private", refs)).toBe("privat");
    expect(formatAuditValue("emailAddress", "a@b.at", refs)).toBe("a@b.at");
    expect(formatAuditValue("emailAddress", null, refs)).toBe("—");
  });

  it("words the visibility of steps, chats and vaults like their settings", () => {
    expect(formatAuditValue("visibility", "public", refs, "step")).toBe(
      "alle im Projekt"
    );
    expect(formatAuditValue("visibility", "private", refs, "chat")).toBe(
      "nur Mitglieder"
    );
    expect(formatAuditValue("visibility", "public", refs, "vault")).toBe(
      "alle im Projekt"
    );
    // An Anfrage is never public any more; its old entries keep their words.
    expect(formatAuditValue("visibility", "public", refs, "submit")).toBe(
      "öffentlich"
    );
  });

  it("names rights in the words of the dashboard", () => {
    expect(formatAuditValue("members", ["assignRights", "read"], refs)).toBe(
      "Rechte zuteilen, Lesen"
    );
    expect(formatAuditValue("members", [], refs)).toBe("keine Rechte");
    expect(formatAuditValue("members", null, refs)).toBe("kein Mitglied");
    const contentRights = ["read", "messages", "documents", "edit"];
    expect(formatAuditValue("members", contentRights, refs)).toBe(
      "Lesen, Schreiben, Dokumente, Bearbeiten"
    );
    expect(formatAuditValue("accessRights", ["all:status", "x:y"], refs)).toBe(
      "Anfrage-Status ändern, x:y"
    );
  });

  it("names Montageteams", () => {
    expect(formatAuditValue("montageTeamId", TEAM, refs)).toBe("Team Süd");
    expect(formatAuditValue("montageTeamId", UNKNOWN, refs)).toBe(
      "Team …f60719"
    );
    expect(formatAuditValue("montageTeamId", null, refs)).toBe("kein Team");
  });

  it("names the current step by its title", () => {
    const withSteps: AuditRefs = {
      ...refs,
      steps: { [TEAM]: { title: "Montage" } },
    };
    expect(formatAuditValue("currentStepId", TEAM, withSteps)).toBe("Montage");
    expect(formatAuditValue("currentStepId", UNKNOWN, withSteps)).toBe(
      "Schritt …f60719"
    );
    // Older answers without step names still show something.
    expect(formatAuditValue("currentStepId", TEAM, refs)).toBe(
      "Schritt …f6071b"
    );
    expect(formatAuditValue("currentStepId", null, refs)).toBe("kein Schritt");
  });

  it("marks a current step that was deleted since", () => {
    const withDeleted: AuditRefs = {
      ...refs,
      steps: { [TEAM]: { title: "Montage", deleted: true } },
    };
    expect(formatAuditValue("currentStepId", TEAM, withDeleted)).toBe(
      "Montage (gelöscht)"
    );
  });
});

describe("describeChange and describeEntry", () => {
  it("names the member a change is about", () => {
    expect(
      describeChange(
        { field: "members", key: USER, before: null, after: ["read"] },
        refs
      )
    ).toEqual({
      label: "Mitglied Maria Muster",
      before: "kein Mitglied",
      after: "Lesen",
    });
    expect(
      describeChange(
        { field: "visibility", before: "private", after: "public" },
        refs
      )
    ).toEqual({ label: "Sichtbarkeit", before: "privat", after: "öffentlich" });
    expect(
      describeChange(
        { field: "visibility", before: "private", after: "public" },
        refs,
        "vault"
      )
    ).toEqual({
      label: "Sichtbarkeit",
      before: "nur Mitglieder",
      after: "alle im Projekt",
    });
  });

  it("says what happened to what", () => {
    expect(describeEntry(entry(), refs)).toBe("Anfrage geändert");
    expect(
      describeEntry(entry({ entityType: "vault", action: "create" }), refs)
    ).toBe("Ablage angelegt");
    expect(
      describeEntry(
        entry({ entityType: "user", entityId: USER, submitId: null }),
        refs
      )
    ).toBe("Benutzer Maria Muster geändert");
  });

  it("names a deleted step by the title its entry kept", () => {
    expect(
      describeEntry(
        entry({ entityType: "step", action: "delete", label: "Montage" }),
        refs
      )
    ).toBe("Schritt „Montage“ gelöscht");
    expect(
      describeEntry(entry({ entityType: "step", action: "delete" }), refs)
    ).toBe("Schritt gelöscht");
    // A deleted step's visibility and members go to "—" / "kein Mitglied".
    expect(
      describeChange(
        { field: "visibility", before: "public", after: null },
        refs,
        "step"
      )
    ).toEqual({ label: "Sichtbarkeit", before: "alle im Projekt", after: "—" });
  });

  it("links to the Anfrage, not for users", () => {
    expect(auditEntryHref(entry())).toBe(`/dashboard/submits/${UNKNOWN}`);
    expect(auditEntryHref(entry({ action: "delete" }))).toBeNull();
    expect(
      auditEntryHref(entry({ entityType: "user", submitId: null }))
    ).toBeNull();
  });
});

describe("changes with their own name", () => {
  it("shows the name and readable values", () => {
    const change = (before: unknown, after: unknown) =>
      describeChange(
        { field: "setting", key: "Termin reservieren", before, after },
        refs,
        "settings"
      );
    expect(change(false, true)).toEqual({
      label: "Termin reservieren",
      before: "aus",
      after: "ein",
    });
    expect(change(500, 1000)).toMatchObject({ before: "500", after: "1.000" });
    expect(change([], ["24.12.2026", "25.12.2026"])).toMatchObject({
      before: "—",
      after: "24.12.2026, 25.12.2026",
    });
    expect(change(null, "")).toMatchObject({ before: "—", after: "—" });
  });

  it("names the new areas", () => {
    expect(
      describeEntry(
        entry({ entityType: "settings", label: "Montagekalender" }),
        refs
      )
    ).toBe("Einstellungen „Montagekalender“ geändert");
  });
});

describe("entityChoices", () => {
  const values = (isOn: () => boolean) =>
    entityChoices(isOn).map(([value]) => value);

  it("has a name for every kind of entry", () => {
    expect(values(() => true).sort()).toEqual([...AUDIT_ENTITY_TYPES].sort());
  });

  it("leaves out what belongs to functions that are off", () => {
    expect(values(() => false)).toContain("submit");
    expect(values(() => false)).not.toContain("role");
  });
});

describe("formatAuditDate", () => {
  it("shows Vienna time", () => {
    expect(formatAuditDate("2026-12-09T10:00:00.000Z")).toContain("11:00");
    expect(formatAuditDate("not a date")).toBe("—");
  });
});
