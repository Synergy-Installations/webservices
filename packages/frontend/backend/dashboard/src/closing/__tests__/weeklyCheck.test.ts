import { describe, expect, it } from "vitest";
import {
  failureReportMail,
  weeklyCheckMail,
} from "../../helper/api/email/officeMails";
import type { StoredArticle } from "../../material/articleStore";
import { exampleLine, exampleOffer } from "../../offers/__tests__/exampleOffer";
import type { Offer } from "../../offers/offer";
import type { ProjectFacts } from "../projects";
import {
  buildCheck,
  CheckEntry,
  parseNote,
  splitByNotes,
  weekdayOf,
} from "../weeklyCheck";
import { failureCode, submitIdIn } from "../failureKinds";

const TODAY = "2027-03-10";
const OPTIONS = { today: TODAY, unchangedDays: 14, priceMaxAgeDays: 90 };

const project = (change: Partial<ProjectFacts> = {}): ProjectFacts => ({
  submitId: "a".repeat(24),
  title: "Dach – Maria Muster",
  source: "funnel",
  createdDay: "2027-03-01",
  step: "Angebot",
  stepSince: null,
  isDone: false,
  closedDay: null,
  lastChange: "2027-03-05",
  montageDay: null,
  kwp: 10,
  offers: [],
  ...change,
});
const offer = (
  state: Offer["release"]["state"],
  validUntil: string,
  asOf = TODAY
): Offer => {
  const base = exampleOffer(state);
  return {
    ...base,
    content: {
      ...base.content,
      validUntil,
      lines: [
        exampleLine({ price: { source: "Liste", assumed: false, asOf } }),
      ],
    },
  };
};
const article = (change: Partial<StoredArticle>): StoredArticle =>
  ({
    _id: "b".repeat(24),
    name: "Kabel",
    active: true,
    price: { cents: 100, source: "Liste", assumed: false, asOf: TODAY },
    ...change,
  }) as StoredArticle;

const check = (
  projects: ProjectFacts[],
  articles: StoredArticle[] = [],
  withOffers = true
) => buildCheck({ projects, articles, withOffers }, OPTIONS);
const rules = (entries: CheckEntry[]) => entries.map(({ rule }) => rule);

describe("buildCheck", () => {
  it("finds nothing where all is well", () => {
    expect(check([project()], [article({})])).toEqual([]);
  });

  it("finds each kind of thing left lying", () => {
    expect(rules(check([project({ step: null })]))).toEqual(["noStep"]);
    expect(rules(check([project({ kwp: 0 })]))).toEqual(["power"]);
    expect(rules(check([project({ lastChange: "2027-02-24" })]))).toEqual([
      "unchanged",
    ]);
    expect(rules(check([project({ lastChange: "2027-02-25" })]))).toEqual([]);
    expect(
      rules(check([project({ offers: [offer("released", "2027-12-31")] })]))
    ).toEqual(["notSent"]);
    expect(
      rules(check([project({ offers: [offer("sent", "2027-03-12")] })]))
    ).toEqual(["expires"]);
    expect(
      rules(check([project({ offers: [offer("sent", "2027-03-01")] })]))
    ).toEqual(["expires"]);
    expect(
      rules(
        check([
          project({ offers: [offer("draft", "2027-12-31", "2026-01-01")] }),
        ])
      )
    ).toEqual(["price"]);
  });

  it("leaves finished projects and unseen offers alone", () => {
    const old = { step: null, kwp: 0, lastChange: "2026-01-01" };
    expect(check([project({ ...old, isDone: true })])).toEqual([]);
    expect(
      check([project({ offers: [offer("released", "2027-03-01")] })], [], false)
    ).toEqual([]);
  });

  it("puts articles together", () => {
    const old = { cents: 1, source: "Liste", assumed: false };
    const entries = check(
      [],
      [
        article({ price: { ...old, asOf: "2026-12-09" } }),
        article({ price: { ...old, asOf: "2026-01-01" }, active: false }),
        article({ name: "Klemme", price: null }),
        article({ name: "Dose", price: null }),
      ]
    );
    expect(entries.map(({ key, text }) => [key, text])).toEqual([
      ["price:articles:old", "Ein Preis ist älter als 90 Tage: „Kabel“."],
      [
        "price:articles:unknown",
        "2 Artikel sind ohne Preis oder ohne Quelle: „Klemme“, „Dose“.",
      ],
    ]);
  });
});

describe("„erledigt“ and „ignorieren bis“", () => {
  const [entry] = check([project({ lastChange: "2027-02-01" })]);

  it("hides what is done until something changes", () => {
    const parsed = parseNote({ key: entry.key, kind: "done" }, [entry], TODAY);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(splitByNotes([entry], [parsed.value], TODAY)).toMatchObject({
      open: [],
      hidden: [{ key: entry.key, kind: "done" }],
    });
    const [later] = check([project({ lastChange: "2027-02-10" })]);
    expect(splitByNotes([later], [parsed.value], TODAY).open).toHaveLength(1);
  });

  it("hides until the chosen day, also if something changes", () => {
    const parsed = parseNote(
      { key: entry.key, kind: "ignore", until: "2027-03-20" },
      [entry],
      TODAY
    );
    if ("error" in parsed) throw new Error(parsed.error);
    const open = (today: string) =>
      splitByNotes([entry], [parsed.value], today).open.length;
    expect(open("2027-03-20")).toBe(0);
    expect(open("2027-03-21")).toBe(1);
  });

  it("refuses wrong days and foreign entries", () => {
    for (const body of [
      { key: "noStep:x", kind: "done" },
      { key: entry.key, kind: "delete" },
      { key: entry.key, kind: "ignore" },
      { key: entry.key, kind: "ignore", until: "2027-03-09" },
      { key: entry.key, kind: "ignore", until: "2029-01-01" },
      null,
    ]) {
      expect(parseNote(body, [entry], TODAY)).toHaveProperty("error");
    }
  });
});

describe("mails to the office", () => {
  it("carry no names", () => {
    const { text, subject } = weeklyCheckMail(
      check([project({ step: null, kwp: 0 })]),
      "https://www.example.com/"
    );
    expect(subject).toBe("Prüfliste: 2 Punkte offen");
    expect(text).toContain("Ohne Schritt: 1\nLeistung fehlt: 1");
    expect(text).toContain(
      "https://www.example.com/at-AT/dashboard/pruefliste"
    );
    expect(text).not.toContain("Maria");
  });

  it("name kind, time and Anfrage of a failure", () => {
    const { text, subject } = failureReportMail(
      [
        {
          kind: "mail",
          submitId: "a".repeat(24),
          code: "EAUTH",
          at: new Date("2027-03-10T08:05:00Z"),
        },
      ],
      "https://www.example.com"
    );
    expect(subject).toBe("Fehlerbericht: 1 Problem");
    expect(text).toContain("09:05");
    expect(text).toContain("EAUTH");
    expect(text).toContain(`/dashboard/submits/${"a".repeat(24)}`);
  });

  it("keep only the code of an error, never its message", () => {
    const error = Object.assign(new Error("550 maria@example.com unknown"), {
      code: "EENVELOPE",
    });
    expect(failureCode(error)).toBe("EENVELOPE");
    expect(failureCode(new TypeError("x"))).toBe("TypeError");
    expect(failureCode({ code: "maria@example.com ist weg" })).toBe("");
    expect(failureCode(null)).toBe("");
    expect(
      submitIdIn(`https://x.at/dashboard/submits/${"c".repeat(24)}/steps`)
    ).toBe("c".repeat(24));
    expect(submitIdIn("https://x.at/dashboard")).toBeNull();
  });
});

it("knows the day of the week", () => {
  expect(weekdayOf("2027-03-08")).toBe("1");
  expect(weekdayOf("2027-03-14")).toBe("0");
});
