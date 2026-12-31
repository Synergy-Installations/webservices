import { describe, expect, it } from "vitest";
import { STEP_TITLES } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import { stepText } from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import {
  getSubmitProgress,
  progressBadge,
  progressLabel,
} from "../detail/submitProgress";
import { activeSubmitTab } from "../tabs/activeSubmitTab";
import {
  addressLine,
  mailHref,
  mapsHref,
  telHref,
} from "../detail/contactLinks";

const steps = [
  "Anfragebearbeitung",
  "Besichtigung",
  "Angebot",
  "Abgeschlossen",
].map((title, index) => ({ _id: `s${index + 1}`, title }));
const submitAt = (index: number) => ({
  currentStepId: steps[index]._id,
  currentStep: { title: steps[index].title },
});

describe("getSubmitProgress", () => {
  it("counts the steps for who sees them all", () => {
    const progress = getSubmitProgress({
      submit: submitAt(1),
      steps,
      seesAllSteps: true,
    });
    expect(progress).toMatchObject({
      position: 2,
      total: 4,
      previous: "Anfragebearbeitung",
      next: "Angebot",
      canOpenStep: true,
    });
    expect(progressLabel(progress)).toBe("Schritt 2 von 4: Besichtigung");
    expect(progressBadge(progress)).toEqual({
      label: "In Arbeit",
      tone: "info",
    });
  });

  it("is over once the office closed the project, at whatever step", () => {
    const progress = getSubmitProgress({
      submit: { ...submitAt(1), isClosed: true },
      steps,
      seesAllSteps: true,
    });
    expect(progress).toMatchObject({ isDone: true, position: 2, next: null });
    expect(progressBadge(progress)).toEqual({
      label: "Abgeschlossen",
      tone: "success",
    });
    const without = getSubmitProgress({
      submit: { isClosed: true },
      steps: [],
      seesAllSteps: true,
    });
    expect(progressBadge(without).label).toBe("Abgeschlossen");
    expect(progressLabel(without)).toBe("Das Projekt ist abgeschlossen.");
    const cancelled = getSubmitProgress({
      submit: { currentStep: { title: "Storniert" }, isClosed: true },
      steps: [],
      seesAllSteps: false,
    });
    expect(progressBadge(cancelled)).toEqual({
      label: "Storniert",
      tone: "neutral",
    });
  });

  it("does not count when only some steps are shared", () => {
    const progress = getSubmitProgress({
      submit: submitAt(2),
      steps: [steps[2]],
      seesAllSteps: false,
    });
    expect(progress).toMatchObject({
      position: null,
      total: null,
      previous: null,
      next: null,
      phase: 1,
      canOpenStep: true,
    });
    expect(progressLabel(progress)).toBe("Aktueller Schritt: Angebot");
  });

  it("offers no link to a step that is not shared", () => {
    const progress = getSubmitProgress({
      submit: submitAt(2),
      steps: [],
      seesAllSteps: false,
    });
    expect(progress.canOpenStep).toBe(false);
    expect(progress.current).toBe("Angebot");
  });

  it("works without steps and without a current step", () => {
    for (const list of [undefined, null, [], steps]) {
      const progress = getSubmitProgress({
        submit: { currentStepId: null, currentStep: null },
        steps: list,
        seesAllSteps: true,
      });
      expect(progress.position).toBeNull();
      expect(progressLabel(progress)).toBe("Gerade läuft kein Schritt.");
      expect(progressBadge(progress).label).toBe("Offen");
    }
    expect(
      getSubmitProgress({ submit: undefined, steps: [], seesAllSteps: false })
        .current
    ).toBe("");
  });

  it("knows when the work is over", () => {
    const badgeOf = (title: string) =>
      progressBadge(
        getSubmitProgress({
          submit: { currentStepId: "x", currentStep: { title } },
          steps: [],
          seesAllSteps: false,
        })
      );
    expect(badgeOf("Abgeschlossen")).toEqual({
      label: "Abgeschlossen",
      tone: "success",
    });
    expect(badgeOf("Storniert").tone).toBe("neutral");
  });
});

describe("stepText", () => {
  it("explains every step of the Vorlage", () => {
    for (const title of Object.values(STEP_TITLES)) {
      const text = stepText(title);
      expect(text.meaning, title).not.toBe("");
      expect(text.phase, title).not.toBeNull();
    }
  });

  it("has a general text for own steps", () => {
    expect(stepText("Gerüst abholen")).toMatchObject({
      phase: null,
      meaning: "",
    });
    expect(stepText(undefined).customer).toContain("Wir melden uns");
  });
});

describe("activeSubmitTab", () => {
  const base = "/at-AT/dashboard/submits/65a1b2c3d4e5f60718293a4b";
  it.each([
    ["", "overview", true],
    ["/", "overview", true],
    ["/angaben", "overview", false],
    ["/steps", "steps", true],
    ["/steps/1/chat", "steps", false],
    ["/chat", "messages", true],
    ["/chats/1/messages", "messages", false],
    ["/vaults", "documents", true],
    ["/assets", "documents", true],
    ["/montagekalender", "appointment", true],
    ["/members", "people", true],
  ])("%s", (path, tab, isExact) => {
    expect(activeSubmitTab(base + path)).toEqual({ tab, isExact });
  });
});

describe("contact links", () => {
  it("makes numbers to dial", () => {
    expect(telHref("0676 / 123 45 67")).toBe("tel:06761234567");
    expect(telHref("+43 (0)676 1234567")).toBe("tel:+436761234567");
    expect(telHref("unbekannt")).toBeNull();
  });

  it("links only real e-mail addresses", () => {
    expect(mailHref(" anna@example.com ")).toBe("mailto:anna@example.com");
    expect(mailHref("anna@example.com?bcc=x@example.com")).toBeNull();
  });

  it("puts an address in one line", () => {
    expect(addressLine("Beispielweg 1,\n4040 Linz\n")).toBe(
      "Beispielweg 1, 4040 Linz"
    );
    expect(mapsHref("Weg 1\nLinz")).toContain("Weg%201%2C%20Linz");
  });
});
