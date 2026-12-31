import { describe, expect, it } from "vitest";
import {
  FEATURE_GROUPS,
  parseFeatureGroup,
  resolveFeatures,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { draftOf, featureNotes, sameDraft } from "../featureDraft";
import { settingsProblem } from "../settingsProblem";

const calendar = FEATURE_GROUPS.find((group) => group.key === "calendar")!;
const offers = FEATURE_GROUPS.find((group) => group.key === "offers")!;

describe("draftOf", () => {
  it("shows numbers as text and can be saved unchanged", () => {
    const states = resolveFeatures(null);
    const draft = draftOf(calendar, states);
    expect(draft.bookingHold).toEqual({
      on: false,
      config: { holdDays: "7", reminderDaysBefore: "2" },
    });
    const parsed = parseFeatureGroup({ group: "calendar", features: draft });
    expect(parsed).toMatchObject({
      values: { bookingHold: { config: states.bookingHold.config } },
    });
  });

  it("notices a change and its way back", () => {
    const stored = draftOf(calendar, resolveFeatures(null));
    const changed = {
      ...stored,
      equipment: { ...stored.equipment!, on: true },
    };
    expect(sameDraft(stored, changed)).toBe(false);
    expect(sameDraft(stored, { ...changed, equipment: stored.equipment })).toBe(
      true
    );
  });
});

describe("featureNotes", () => {
  const states = resolveFeatures(null);
  const draft = draftOf(offers, states);

  it("says what customers notice, until it is on", () => {
    expect(featureNotes("offerAcceptOnline", states, draft).effects).toContain(
      "Das sehen auch Kunden."
    );
    const on = resolveFeatures({ offerAcceptOnline: { on: true } });
    expect(featureNotes("offerAcceptOnline", on, draft).effects).toEqual([]);
  });

  it("names what has to be on as well", () => {
    expect(featureNotes("offerAiDraft", states, draft).needs).toBe("Angebote");
    const withOffers = { ...draft, offers: { on: true, config: {} } };
    expect(featureNotes("offerAiDraft", states, withOffers).needs).toBeNull();
    expect(featureNotes("offers", states, draft).needs).toBeNull();
  });

  it("also looks into other groups", () => {
    const billing = FEATURE_GROUPS.find((group) => group.key === "billing")!;
    const needs = (stored: unknown) => {
      const now = resolveFeatures(stored);
      return featureNotes("subscriptions", now, draftOf(billing, now)).needs;
    };
    expect(needs(null)).toBe("Eigene Bereiche für Firmen");
    expect(needs({ companies: { on: true } })).toBeNull();
  });
});

describe("settingsProblem", () => {
  it("marks the fields the server refused", () => {
    expect(
      settingsProblem({ status: 400, data: { fields: { iban: "Falsch." } } })
        .fields
    ).toEqual({ iban: "Falsch." });
  });

  it.each([[undefined], [{ status: "FETCH_ERROR" }], [{ status: 500 }]])(
    "keeps calm for %j",
    (error) => {
      const { message, fields } = settingsProblem(error);
      expect(message).toContain("Nicht gespeichert");
      expect(fields).toEqual({});
    }
  );
});
