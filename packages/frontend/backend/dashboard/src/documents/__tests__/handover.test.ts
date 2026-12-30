import { describe, expect, it } from "vitest";
import {
  guessGroup,
  handoverGroups,
  HandoverItem,
  hiddenItems,
  parseHandoverItems,
  releaseProblem,
} from "../handover";
import { projectFiles } from "../projectFiles";

const ALL = projectFiles({
  data: {
    q: {
      form: {
        f: {
          selected: {
            selectedFiles: [
              {
                name: "Dach.jpg",
                downloadUrl:
                  "https://synergy-webservices-assets.b-cdn.net/user-upload/funnel/abc/dach.jpg",
              },
              { name: "Fremd.jpg", downloadUrl: "https://example.com/x.jpg" },
              {
                name: "Trick.jpg",
                downloadUrl:
                  "https://synergy-webservices-assets.b-cdn.net/user-upload/dashboard/x/y.jpg",
              },
            ],
          },
        },
      },
    },
  },
  steps: [
    {
      _id: "s1",
      title: "Inbetriebnahme",
      assets: [
        { name: "Prüfbefund.pdf", filePath: "/f/befund.pdf", size: 5 },
        { name: "Prüfbefund.pdf", filePath: "/f/befund.pdf" },
        null,
      ],
      tasks: [
        { photos: [{ name: "zaehler.jpg", filePath: "/f/zaehler.jpg" }] },
      ],
    },
  ],
  services: [],
  vaults: [
    {
      _id: "v1",
      title: "Intern",
      files: [{ name: "Kalkulation.pdf", filePath: "/f/intern.pdf" }],
    },
  ],
});
const READABLE = ALL.filter((file) => file.kind !== "vault");
const item = (
  filePath: string,
  group: HandoverItem["group"] = "other"
): HandoverItem => ({ filePath, group });

describe("files of an Anfrage", () => {
  it("lists every file once and only from our own storage", () => {
    expect(ALL.map((file) => file.filePath)).toEqual([
      "/user-upload/funnel/abc/dach.jpg",
      "/f/befund.pdf",
      "/f/zaehler.jpg",
      "/f/intern.pdf",
    ]);
    expect(ALL[0]).toMatchObject({ kind: "answers", isImage: true });
    expect(ALL[2]).toMatchObject({ kind: "task", source: "Inbetriebnahme" });
  });

  it("guesses the group", () => {
    const guess = (name: string, isImage = false) =>
      guessGroup({ name, isImage });
    expect(guess("Prüfbefund.pdf".normalize("NFD"))).toBe("inspection");
    expect(guess("Fertigmeldung Netz.pdf")).toBe("completion");
    expect(guess("Datenblatt-Modul.pdf")).toBe("datasheets");
    expect(guess("Stringplan.pdf")).toBe("plans");
    expect(guess("IMG_1.jpg", true)).toBe("photos");
    expect(guess("Sonstwas.pdf")).toBe("other");
  });
});

describe("Abschlussmappe", () => {
  it("never takes a file the user may not read", () => {
    expect(
      parseHandoverItems(
        [
          item("/f/befund.pdf", "inspection"),
          item("/f/befund.pdf", "plans"),
          item("/f/intern.pdf"),
          item("/gibt/es/nicht.pdf"),
          { filePath: "/f/zaehler.jpg", group: "erfunden" },
        ],
        READABLE,
        [],
        ALL
      )
    ).toEqual({ value: [item("/f/befund.pdf", "inspection")] });
  });

  it("never shows one either, and keeps it for those who may", () => {
    const items = [item("/f/intern.pdf"), item("/f/befund.pdf", "inspection")];
    expect(JSON.stringify(handoverGroups(items, READABLE))).not.toContain(
      "intern"
    );
    expect(hiddenItems(items, READABLE, ALL)).toEqual([items[0]]);
    expect(parseHandoverItems([], READABLE, items, ALL)).toEqual({
      value: [items[0]],
    });
    expect(releaseProblem(items, READABLE, ALL)).toContain("nicht sehen");
    expect(releaseProblem(items, ALL, ALL)).toBeNull();
  });

  it("says what is missing without blocking the release", () => {
    const items = [item("/f/befund.pdf", "inspection")];
    const missing = handoverGroups(items, READABLE)
      .filter((group) => group.isMissing)
      .map((group) => group.label);
    expect(missing).toEqual([
      "Datenblätter",
      "Pläne",
      "Fertigmeldung",
      "Fotos",
    ]);
    expect(releaseProblem(items, READABLE, ALL)).toBeNull();
    expect(releaseProblem([], READABLE, ALL)).toContain("auswählen");
    expect(releaseProblem([item("/weg.pdf")], READABLE, ALL)).toContain(
      "auswählen"
    );
  });

  it("leaves out files that were deleted in the meantime", () => {
    const groups = handoverGroups([item("/weg.pdf", "plans")], ALL);
    expect(groups.flatMap((group) => group.files)).toEqual([]);
  });
});
