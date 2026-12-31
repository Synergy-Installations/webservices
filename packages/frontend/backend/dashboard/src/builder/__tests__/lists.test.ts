import { describe, expect, it } from "vitest";
import {
  arranged,
  listFor,
  menuChanges,
  parseMenuSetup,
  readMenuSetup,
  sortedEntries,
} from "../lists";

const ENTRIES = ["submits", "offers", "calendar", "teams"].map((key) => ({
  key,
  label: key.toUpperCase(),
}));
const list = (over = {}) => ({ order: [], names: {}, hidden: [], ...over });

describe("arranged", () => {
  it("is as in the program without an arrangement", () => {
    expect(arranged(ENTRIES, null, "menu")).toEqual(ENTRIES);
    expect(arranged(ENTRIES, list(), "menu")).toEqual(ENTRIES);
  });

  it("takes the order, the names and leaves out what is hidden", () => {
    const setup = list({
      order: ["calendar", "submits"],
      names: { calendar: "Termine" },
      hidden: ["teams"],
    });
    expect(arranged(ENTRIES, setup, "menu").map(({ label }) => label)).toEqual([
      "Termine",
      "SUBMITS",
      "OFFERS",
    ]);
  });

  it("never loses „Alle Anfragen“ and „Einstellungen“", () => {
    const setup = list({ hidden: ["submits", "settings", "offers"] });
    const entries = [...ENTRIES, { key: "settings", label: "Einstellungen" }];
    const keys = arranged(entries, setup, "menu").map(({ key }) => key);
    expect(keys).toEqual(["submits", "calendar", "teams", "settings"]);
    expect(readMenuSetup({ menu: { everyone: setup } }).menu.everyone).toEqual(
      list({ hidden: ["offers"] })
    );
  });

  it("puts what is new behind its neighbour in the program", () => {
    expect(
      sortedEntries(ENTRIES, ["teams", "submits", "calendar"]).map(
        ({ key }) => key
      )
    ).toEqual(["teams", "submits", "offers", "calendar"]);
    expect(sortedEntries(ENTRIES, ["offers"]).map(({ key }) => key)).toEqual([
      "submits",
      "offers",
      "calendar",
      "teams",
    ]);
  });
});

describe("the menu of a company", () => {
  it("goes from the own role over the kind of person to everyone", () => {
    const setup = readMenuSetup({
      menu: {
        everyone: list({ hidden: ["teams"] }),
        office: list({ hidden: ["calendar"] }),
        "role:bau": list({ hidden: ["offers"] }),
      },
    });
    const hidden = (base: any, own: any = null) =>
      listFor(setup, "menu", { base, own })?.hidden;
    expect(hidden("office", "role:bau")).toEqual(["offers"]);
    expect(hidden("office", "role:other")).toEqual(["calendar"]);
    expect(hidden("crew")).toEqual(["teams"]);
    expect(listFor(setup, "tabs", { base: "crew", own: null })).toBeNull();
  });

  it.each([[null], ["text"], [{ menu: [1] }], [{ menu: { boss: {} } }]])(
    "reads %j as empty",
    (stored) => {
      expect(readMenuSetup(stored)).toEqual({ menu: {}, tabs: {}, home: {} });
    }
  );

  it("says which name is too long and which role is unknown", () => {
    const parsed = parseMenuSetup({
      menu: { everyone: { names: { offers: "x".repeat(41) } } },
      tabs: { boss: {} },
    });
    expect(parsed).toEqual({
      errors: {
        "menu.offers": "Der Name ist zu lang, höchstens 40 Zeichen.",
        tabs: "Diese Rolle gibt es nicht.",
      },
    });
  });

  it("describes a change with the names people know", () => {
    const before = readMenuSetup(null);
    const after = readMenuSetup({
      menu: {
        crew: { names: { calendar: "Termine" }, hidden: ["teamSignup"] },
      },
    });
    expect(menuChanges(before, after)).toEqual([
      {
        key: "Menü – Montageteam",
        before: null,
        after:
          "Ausgeblendet: Als Montageteam registrieren · „Montagekalender“ heißt „Termine“",
      },
    ]);
    expect(menuChanges(after, after)).toEqual([]);
  });
});
