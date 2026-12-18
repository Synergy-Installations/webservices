import { describe, it, expect } from "vitest";
import {
  buildStepTemplate,
  EMPTY_SCOPE,
} from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import { compareWithSteps } from "@com.synergy/frontend-backend-dashboard/templateMatching";
import {
  appliedText,
  createLabel,
  initialSelection,
  scopeLines,
  taskCountText,
  templateErrorText,
} from "../templates/templateDisplay";

describe("scopeLines", () => {
  it("says up to where we mount and what we supply", () => {
    expect(
      scopeLines({
        handover: "uess",
        components: ["unterkonstruktion", "paneele"],
        extraWork: true,
        specialGround: false,
      })
    ).toEqual([
      "Montage bis: Überspannungsschutz",
      "Wir liefern: Unterkonstruktion und Paneele",
      "Mit Zusatzarbeiten",
    ]);
  });

  it("asks to choose when the Anfrage tells nothing", () => {
    expect(scopeLines(EMPTY_SCOPE)).toEqual([
      "Die Anfrage sagt nicht, bis wohin wir montieren und was wir liefern. Bitte wählen Sie die Schritte selbst.",
    ]);
  });
});

describe("initialSelection", () => {
  it("ticks the proposed steps that are not there yet", () => {
    const rows = compareWithSteps(
      buildStepTemplate({ ...EMPTY_SCOPE, components: ["wallbox"] }),
      ["Anfragebearbeitung"]
    );
    const ticked = initialSelection(rows);
    expect(ticked).not.toContain("anfrage");
    expect(ticked).not.toContain("planung");
    expect(ticked).toContain("material");
    expect(ticked).toContain("montage");
  });
});

describe("createLabel", () => {
  it("counts the ticked steps", () => {
    expect(createLabel(0, false)).toBe("Keinen Schritt gewählt");
    expect(createLabel(1, false)).toBe("1 Schritt anlegen");
    expect(createLabel(9, false)).toBe("9 Schritte anlegen");
    expect(createLabel(2, true)).toBe("2 Schritte ergänzen");
  });
});

describe("taskCountText", () => {
  it("one or more", () => {
    expect(taskCountText(1)).toBe("1 Aufgabe");
    expect(taskCountText(4)).toBe("4 Aufgaben");
  });
});

describe("appliedText", () => {
  it("says how many steps are new and which one is current", () => {
    expect(
      appliedText({
        created: [
          { _id: "1", title: "Anfragebearbeitung" },
          { _id: "2", title: "Montage" },
        ],
        currentStepId: "1",
      })
    ).toBe(
      "2 Schritte angelegt. „Anfragebearbeitung“ ist jetzt der aktuelle Schritt."
    );
    expect(
      appliedText({
        created: [{ _id: "2", title: "Montage" }],
        currentStepId: null,
      })
    ).toBe("1 Schritt angelegt.");
    expect(appliedText({ created: [], currentStepId: null })).toBe(
      "Die gewählten Schritte sind schon da."
    );
  });
});

describe("templateErrorText", () => {
  it("explains rights and missing Anfragen, else asks to try again", () => {
    expect(templateErrorText({ status: 403, data: { error: "x" } })).toBe(
      "Schritte aus der Vorlage anlegen dürfen nur Admins und wer Projekte anlegen darf."
    );
    expect(templateErrorText({ status: 404 })).toBe(
      "Diese Anfrage gibt es nicht (mehr)."
    );
    expect(
      templateErrorText({
        status: 400,
        data: { error: "Bitte mindestens einen Schritt wählen." },
      })
    ).toBe("Bitte mindestens einen Schritt wählen.");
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
