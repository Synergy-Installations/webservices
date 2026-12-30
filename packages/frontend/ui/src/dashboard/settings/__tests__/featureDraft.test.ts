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
  const draft = draftOf(offers, resolveFeatures(null));

  it("says what customers notice, until it is on", () => {
    expect(featureNotes("offerAcceptOnline", false, draft).effects).toContain(
      "Das sehen auch Kunden."
    );
    expect(featureNotes("offerAcceptOnline", true, draft).effects).toEqual([]);
  });

  it("names what has to be on as well", () => {
    expect(featureNotes("offerAiDraft", false, draft).needs).toBe("Angebote");
    const withOffers = { ...draft, offers: { on: true, config: {} } };
    expect(featureNotes("offerAiDraft", false, withOffers).needs).toBeNull();
    expect(featureNotes("offers", false, draft).needs).toBeNull();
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
