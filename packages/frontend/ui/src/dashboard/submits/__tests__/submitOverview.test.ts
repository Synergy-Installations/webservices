import { describe, expect, it } from "vitest";
import {
  countLabel,
  groupSubmitsByStatus,
  isDoneStatusLabel,
  receivedLabel,
  sortNewestFirst,
} from "../submitOverview";

const submit = (
  id: string,
  createdAt: string | null,
  stepTitle?: string,
  color?: string
) => ({
  _id: id,
  createdAt,
  currentStep: stepTitle
    ? { title: stepTitle, status: color ? { color } : undefined }
    : null,
});

describe("groupSubmitsByStatus", () => {
  it("groups by current step: new ones first, finished ones last", () => {
    const groups = groupSubmitsByStatus([
      submit("a", "2026-12-01T10:00:00Z", "Montage"),
      submit("b", "2026-12-02T10:00:00Z", "Abgeschlossen"),
      submit("c", "2026-12-03T10:00:00Z"),
      submit("d", "2026-12-04T10:00:00Z", "Angebot"),
      submit("e", "2026-12-05T10:00:00Z", "Montage", "#16a34a"),
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      "Kein Schritt aktiv",
      "Angebot",
      "Montage",
      "Abgeschlossen",
    ]);
    const montage = groups.find((group) => group.label === "Montage")!;
    expect(montage.submits.map((item) => item._id)).toEqual(["e", "a"]);
    // The colour of the newest Anfrage of the group.
    expect(montage.color).toBe("#16a34a");
    expect(groups[0].source).toBe("none");
  });

  it("template steps in the order of the work, then own steps by name", () => {
    const titles = [
      "Zählertausch",
      "Abgeschlossen",
      "Montage",
      "Materialbeschaffung",
      "Dach ansehen",
      "Planung",
      "Anfragebearbeitung",
    ];
    expect(
      groupSubmitsByStatus(
        titles.map((title, index) =>
          submit(String(index), "2026-12-01T10:00:00Z", title)
        )
      ).map((group) => group.label)
    ).toEqual([
      "Anfragebearbeitung",
      "Planung",
      "Materialbeschaffung",
      "Montage",
      "Dach ansehen",
      "Zählertausch",
      "Abgeschlossen",
    ]);
  });

  it("is empty without Anfragen", () => {
    expect(groupSubmitsByStatus([])).toEqual([]);
  });
});

describe("sortNewestFirst", () => {
  it("puts the newest first and those without a date last, stable", () => {
    expect(
      sortNewestFirst([
        submit("old", "2026-01-01T00:00:00Z"),
        submit("none-1", null),
        submit("new", "2026-12-01T00:00:00Z"),
        submit("none-2", null),
      ]).map((item) => item._id)
    ).toEqual(["new", "old", "none-1", "none-2"]);
  });
});

describe("isDoneStatusLabel", () => {
  it("knows finished steps", () => {
    expect(isDoneStatusLabel("Abgeschlossen")).toBe(true);
    expect(isDoneStatusLabel("Montage fertig")).toBe(true);
    expect(isDoneStatusLabel("Storniert")).toBe(true);
    expect(isDoneStatusLabel("Montage")).toBe(false);
    expect(isDoneStatusLabel("Angebot")).toBe(false);
  });
});

describe("labels", () => {
  it("counts Anfragen", () => {
    expect(countLabel(1)).toBe("1 Anfrage");
    expect(countLabel(4)).toBe("4 Anfragen");
  });

  it("shows when an Anfrage came in", () => {
    expect(receivedLabel(submit("x", "2026-12-10T10:00:00Z"))).toBe(
      "Eingang 10.12.2026"
    );
    expect(receivedLabel({ _id: "not-an-object-id" })).toBe("");
  });

  it("adds the source unless it is the questionnaire", () => {
    const pv = {
      ...submit("x", "2026-12-10T10:00:00Z"),
      source: "pv-configurator",
    };
    expect(receivedLabel(pv)).toBe("Eingang 10.12.2026 · PV-Konfigurator");
    const manual = { ...submit("y", "2026-12-10T10:00:00Z"), manual: {} };
    expect(receivedLabel(manual)).toBe(
      "Eingang 10.12.2026 · Vom Büro aufgenommen"
    );
  });
});
