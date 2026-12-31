import { describe, expect, it } from "vitest";
import { asWritten, eachOf, ourWords, translator } from "../translate";

const t = translator({
  Speichern: "Save",
  Anfragen: "Enquiries",
  Aufträge: "Jobs",
  Anlage: "System",
  "Anlage#Datei": "Attachment",
  offen: "open",
  erledigt: "done",
  "Noch {} Tage": "{} days left",
  "{} bis {}": "{1t} to {2}",
  "Von {} an {}": "To {2} from {1}",
  "Status: {}": "Status: {1t}",
  "Beilage: {}": "Enclosed: {1t#Datei}",
  "Es fehlt: {}": "Missing: {1l}",
  "Fällig am {}": "Due on {1d}",
  "Hilfe: {}": "Help: {1t}",
  "{}: Anfragen": "{}: enquiries",
  "Firma {} löschen?": "Delete company {}?",
  "Firma {}": "Company {}",
  "(fest)": "(fixed)",
});

describe("German", () => {
  it("gives back what it got", () => {
    for (const text of ["Speichern", "Noch 3 Tage", "", null, undefined]) {
      expect(asWritten(text)).toBe(text);
    }
    const names = { a: "Speichern" };
    expect(asWritten.all(names)).toBe(names);
  });
});

describe("English", () => {
  it("finds whole texts", () => {
    expect(t("Speichern")).toBe("Save");
    expect(t(" (fest)")).toBe(" (fixed)");
  });

  it("leaves out what is not there", () => {
    expect(t(null)).toBeNull();
    expect(t(undefined)).toBeUndefined();
    expect(t("")).toBe("");
    expect(t("Etwas ganz anderes")).toBe("Etwas ganz anderes");
  });

  it("tells two meanings apart by the hint", () => {
    expect(t("Anlage")).toBe("System");
    expect(t("Anlage", "Datei")).toBe("Attachment");
    // Without an entry of its own the word itself counts.
    expect(t("Speichern", "Datei")).toBe("Save");
    expect(t("Beilage: Anlage")).toBe("Enclosed: Attachment");
  });

  it("fits the finished sentence to its pattern", () => {
    expect(t("Noch 3 Tage")).toBe("3 days left");
    expect(t("Von Eva an Max")).toBe("To Max from Eva");
    expect(t("Fällig am Montag, 4. Jänner 2027")).toBe(
      "Due on Monday, 4 January 2027"
    );
  });

  it("translates only values that are surely ours", () => {
    expect(t("Status: offen")).toBe("Status: open");
    // The name of a company that is also a word of ours.
    expect(t("Firma Anfragen")).toBe("Company Anfragen");
    expect(t("Es fehlt: Aufträge, Zebra, Anlage")).toBe(
      "Missing: Jobs, Zebra, System"
    );
  });

  it("takes the whole text before a pattern", () => {
    const own = translator({ "Tag {}": "Day {}", "Tag 1": "First day" });
    expect(own("Tag 1")).toBe("First day");
    expect(own("Tag 2")).toBe("Day 2");
  });

  it("takes the closest pattern", () => {
    expect(t("Firma Adler löschen?")).toBe("Delete company Adler?");
    expect(t("Firma Adler")).toBe("Company Adler");
  });

  it("prefers the pattern whose value it knows", () => {
    // „{}: Anfragen“ has more fixed letters.
    expect(t("Hilfe: Anfragen")).toBe("Help: Enquiries");
    expect(t("Zebra: Anfragen")).toBe("Zebra: enquiries");
  });

  it("gives the same whatever order the files are read in", () => {
    const entries = Object.entries({
      "a {} c": "1 {}",
      "a b {}": "2 {}",
      "{} b c": "3 {}",
    });
    const there = translator(Object.fromEntries(entries));
    const back = translator(Object.fromEntries(entries.reverse()));
    expect(there("a b c")).toBe(back("a b c"));
  });

  it("translates several texts in one line, part by part", () => {
    expect(t("offen · Zebra · erledigt")).toBe("open · Zebra · done");
    expect(t("offen, erledigt")).toBe("open, done");
    expect(t("offen, Zebra")).toBe("offen, Zebra");
    const joined = translator({ offen: "open", "{} · offen": "{1} is open" });
    expect(joined("Zebra · offen")).toBe("Zebra is open");
  });

  it("is not confused by signs in names", () => {
    for (const name of [
      "{}",
      "{1t}",
      "{",
      "$&",
      "$1",
      "a.*b",
      "(x",
      "zwei\nZeilen",
      "\\",
    ]) {
      expect(t(`Firma ${name} löschen?`)).toBe(`Delete company ${name}?`);
    }
  });

  it("stays quick with a long text", () => {
    const long = "offen bis Anlage: Hilfe, ".repeat(400);
    const start = Date.now();
    t(`Status: ${long}`);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it("translates names by their key", () => {
    expect(t.all({ a: "offen", b: "erledigt" })).toEqual({
      a: "open",
      b: "done",
    });
    expect(t.all([["a", "offen"]])).toEqual([["a", "open"]]);
  });
});

it("leaves alone what somebody typed over", () => {
  const names = { a: "Anfragen" };
  expect(ourWords("Anfragen", names, t)).toBe("Enquiries");
  expect(ourWords("Speichern", names, t)).toBe("Speichern");
});

it("translates a list part by part", () => {
  expect(eachOf("offen, Zebra, erledigt", t)).toBe("open, Zebra, done");
});
