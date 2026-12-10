import { describe, it, expect } from "vitest";
import type { TemplateComparison } from "@com.synergy/frontend-backend-dashboard/templateMatching";
import {
  appliedText,
  applyLabel,
  badgeText,
  combineHint,
  fitText,
  notCoveredText,
  serviceLabels,
  stepCountText,
  templateErrorText,
} from "../templates/templateDisplay";

const row = (over: Partial<TemplateComparison> = {}): TemplateComparison => ({
  template: {
    id: "pv-speicher",
    title: "PV-Anlage mit Speicher",
    description: "",
    services: ["pv", "speicher"],
    steps: [],
  },
  matched: ["pv", "speicher"],
  missing: [],
  notCovered: [],
  fits: true,
  recommended: true,
  steps: [
    { title: "Anfrage prüfen", exists: true },
    { title: "Montage", exists: false },
    { title: "Abgeschlossen", exists: false },
  ],
  missingSteps: 2,
  ...over,
});

describe("serviceLabels", () => {
  it("names the services, unknown keys as they are", () => {
    expect(serviceLabels(["pv", "speicher", "neu"])).toEqual([
      "PV-Module",
      "Speicher",
      "neu",
    ]);
  });
});

describe("fitText", () => {
  it("says why a template fits or not", () => {
    expect(fitText(row())).toBe("Passt zur Anfrage: PV-Module, Speicher");
    expect(fitText(row({ matched: [], missing: [] }))).toBe(
      "Passt zu jeder Anfrage"
    );
    expect(
      fitText(row({ fits: false, matched: ["pv"], missing: ["speicher"] }))
    ).toBe("Nicht in der Anfrage: Speicher");
  });
});

describe("what a template does not cover", () => {
  const partly = { notCovered: ["wallbox"], recommended: false };

  it("is said for templates that fit", () => {
    expect(notCoveredText(row())).toBe("");
    expect(notCoveredText(row(partly))).toBe("Nicht in der Vorlage: Wallbox");
    // Does not fit, or fits every Anfrage: the first line says enough.
    expect(notCoveredText(row({ ...partly, fits: false }))).toBe("");
    expect(notCoveredText(row({ ...partly, matched: [] }))).toBe("");
  });

  it("shows in the badge", () => {
    expect(badgeText(row())).toBe("Empfohlen");
    expect(badgeText(row({ recommended: false }))).toBe("Passt");
    expect(badgeText(row(partly))).toBe("Passt zum Teil");
    expect(badgeText(row({ recommended: false, fits: false }))).toBeNull();
  });

  it("suggests several templates only if none covers everything", () => {
    expect(combineHint([row(), row(partly)])).toBe("");
    expect(combineHint([row(partly)])).toBe("");
    expect(combineHint([])).toBe("");
    expect(combineHint([row({ notCovered: ["wallbox"] })])).toBe(
      "Keine Vorlage deckt alles ab. Sie können mehrere nacheinander anlegen, doppelte Schritte entstehen nicht."
    );
  });
});

describe("stepCountText", () => {
  it("counts the steps that are there already", () => {
    expect(stepCountText(row())).toBe("1 von 3 Schritten schon da");
    expect(
      stepCountText(
        row({
          missingSteps: 3,
          steps: row().steps.map((step) => ({ ...step, exists: false })),
        })
      )
    ).toBe("3 Schritte");
    expect(
      stepCountText(
        row({ missingSteps: 1, steps: [{ title: "A", exists: false }] })
      )
    ).toBe("1 Schritt");
  });
});

describe("applyLabel", () => {
  it("creates, adds what is missing, or has nothing to do", () => {
    expect(applyLabel(row(), false)).toBe("Schritte anlegen");
    expect(applyLabel(row(), true)).toBe("2 fehlende Schritte ergänzen");
    expect(applyLabel(row({ missingSteps: 1 }), true)).toBe(
      "1 fehlenden Schritt ergänzen"
    );
    expect(applyLabel(row({ missingSteps: 0 }), true)).toBe("Alle Schritte da");
  });
});

describe("appliedText", () => {
  it("says how many steps are new and which one is current", () => {
    expect(
      appliedText({
        created: [
          { _id: "1", title: "Anfrage prüfen" },
          { _id: "2", title: "Montage" },
        ],
        currentStepId: "1",
      })
    ).toBe(
      "2 Schritte angelegt. „Anfrage prüfen“ ist jetzt der aktuelle Schritt."
    );
    expect(
      appliedText({
        created: [{ _id: "2", title: "Montage" }],
        currentStepId: null,
      })
    ).toBe("1 Schritt angelegt.");
    expect(appliedText({ created: [], currentStepId: null })).toBe(
      "Alle Schritte der Vorlage sind schon da."
    );
  });
});

describe("templateErrorText", () => {
  it("explains rights and missing Anfragen, else asks to try again", () => {
    expect(templateErrorText({ status: 403, data: { error: "x" } })).toBe(
      "Schritte aus Vorlagen anlegen dürfen nur Admins und wer Projekte anlegen darf."
    );
    expect(templateErrorText({ status: 404 })).toBe(
      "Diese Anfrage gibt es nicht (mehr)."
    );
    expect(
      templateErrorText({
        status: 400,
        data: { error: "Diese Vorlage gibt es nicht." },
      })
    ).toBe("Diese Vorlage gibt es nicht.");
    for (const error of [
      { status: 400, data: { error: "Invalid request" } },
      { status: 500 },
      { status: "FETCH_ERROR" },
      undefined,
    ]) {
      expect(templateErrorText(error)).toBe(
        "Das hat nicht geklappt. Bitte noch einmal versuchen."
      );
    }
  });
});
