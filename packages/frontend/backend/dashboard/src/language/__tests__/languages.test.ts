import { describe, expect, it } from "vitest";
import { translateDays } from "../days";
import {
  apiPath,
  inLanguage,
  languageOfLocale,
  languageOfPath,
} from "../languages";
import {
  currentLanguage,
  runInLanguage,
  say,
  wordsIn,
} from "../serverLanguage";

describe("the language in the address", () => {
  it("is read from the beginning", () => {
    expect(languageOfPath("/en")).toBe("en");
    expect(languageOfPath("/en/api/dashboard/me")).toBe("en");
    expect(languageOfPath("/at-AT/dashboard")).toBe("de");
    expect(languageOfPath("/api/dashboard/me")).toBe("de");
    expect(languageOfPath("/ende/en")).toBe("de");
    expect(languageOfLocale("en")).toBe("en");
    expect(languageOfLocale(undefined)).toBe("de");
  });

  it("is changed and the rest stays", () => {
    expect(inLanguage("/at-AT/dashboard?a=/en/x", "en")).toBe(
      "/en/dashboard?a=/en/x"
    );
    expect(inLanguage("https://a.example.com/en/dashboard", "de")).toBe(
      "https://a.example.com/at-AT/dashboard"
    );
    expect(inLanguage("https://a.example.com/en", "de")).toBe(
      "https://a.example.com/at-AT"
    );
    // No language in it: nothing to change.
    expect(inLanguage("/dashboard/en", "en")).toBe("/dashboard/en");
    expect(inLanguage("https://a.example.com", "en")).toBe(
      "https://a.example.com"
    );
  });

  it("is left out where there is no page", () => {
    expect(apiPath("/api/dashboard/me")).toBe("/api/dashboard/me");
  });
});

describe("days in words", () => {
  it.each([
    ["Montag, 4. Jänner 2027", "Monday, 4 January 2027"],
    ["Mo. 04.01.2027", "Mon 04.01.2027"],
    ["Mo–Fr", "Mon–Fri"],
    ["4. Jänner 2027 um 08:00 Uhr", "4 January 2027 at 08:00"],
    ["heute", "today"],
    // Numbers keep their form, and so does every other text.
    ["31.12.2026", "31.12.2026"],
    ["1.234,50 €", "1.234,50 €"],
    ["Montag bei Eva", "Montag bei Eva"],
  ])("%s", (german, english) => {
    expect(translateDays(german)).toBe(english);
  });
});

describe("the language of a request", () => {
  it("is German without a frame", () => {
    expect(currentLanguage()).toBe("de");
    expect(say("Speichern")).toBe("Speichern");
  });

  it("counts inside its frame only, also after waiting", async () => {
    const [english, german] = await Promise.all([
      runInLanguage("en", async () => {
        await new Promise((done) => setTimeout(done, 5));
        return say("Speichern");
      }),
      runInLanguage("de", async () => say("Speichern")),
    ]);
    expect([english, german]).toEqual(["Save", "Speichern"]);
    expect(say("Speichern")).toBe("Speichern");
  });

  it("can be chosen for a text to somebody", () => {
    expect(wordsIn("en")("Speichern")).toBe("Save");
    expect(wordsIn("de")("Speichern")).toBe("Speichern");
  });
});
