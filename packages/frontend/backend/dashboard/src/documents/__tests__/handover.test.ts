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

const SUBMIT = "65a1b2c3d4e5f60718293a4b";
const own = (name: string) => `/user-upload/dashboard/${SUBMIT}/${name}`;
const BEFUND = own("befund.pdf");
const ZAEHLER = own("zaehler.jpg");
const INTERN = own("intern.pdf");

const ALL = projectFiles({
  submitId: SUBMIT,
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
        { name: "Prüfbefund.pdf", filePath: BEFUND, size: 5 },
        { name: "Prüfbefund.pdf", filePath: BEFUND },
        { name: "Fremd.pdf", filePath: "/user-upload/dashboard/x/fremd.pdf" },
        null,
      ],
      tasks: [{ photos: [{ name: "zaehler.jpg", filePath: ZAEHLER }] }],
    },
  ],
  services: [],
  papers: [{ _id: "p1", pdf: null }],
  vaults: [
    {
      _id: "v1",
      title: "Intern",
      files: [{ name: "Kalkulation.pdf", filePath: INTERN }],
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
      BEFUND,
      ZAEHLER,
      INTERN,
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
          item(BEFUND, "inspection"),
          item(BEFUND, "plans"),
          item(INTERN),
          item("/gibt/es/nicht.pdf"),
          { filePath: ZAEHLER, group: "erfunden" },
        ],
        READABLE,
        [],
        ALL
      )
    ).toEqual({ value: [item(BEFUND, "inspection")] });
  });

  it("never shows one either, and keeps it for those who may", () => {
    const items = [item(INTERN), item(BEFUND, "inspection")];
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
    const items = [item(BEFUND, "inspection")];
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
