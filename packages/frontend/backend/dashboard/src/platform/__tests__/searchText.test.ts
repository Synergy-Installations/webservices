import { describe, expect, it } from "vitest";
import {
  foldText,
  queryWords,
  textMatches,
  typoKeysOf,
  wordFilter,
  wordsOf,
} from "../searchText";

describe("words to search by", () => {
  it("umlauts and accents do not matter", () => {
    for (const name of ["Müller", "Mueller", "MULLER", "Müllér"]) {
      expect(foldText(name)).toBe("muller");
    }
    expect(foldText("Straße Größe")).toBe("strasse grosse");
  });

  it("every word once, without signs", () => {
    expect(wordsOf(["Dach-Müller, 8010 Graz", null, "Dach"])).toEqual([
      "dach",
      "muller",
      "8010",
      "graz",
    ]);
    expect(wordsOf(["a b c d"], 2)).toEqual(["a", "b"]);
  });

  it("finds the start of a word and forgives one letter", () => {
    const found = (query: string) =>
      textMatches(query, ["Berta Müller", "Garage in Leibnitz"]);
    expect(found("mül")).toBe(true);
    expect(found("Garage Mueller")).toBe(true);
    // Missing, wrong, swapped, one too many.
    for (const typo of ["mller", "miller", "mlüler", "mülller"]) {
      expect(found(typo), typo).toBe(true);
    }
    expect(found("Maier")).toBe(false);
    expect(found("Berta Maier")).toBe(false);
  });

  it("a number with another digit is another number", () => {
    expect(typoKeysOf(["8010", "abc"])).toEqual([]);
    expect(textMatches("8011", ["8010 Graz"])).toBe(false);
  });

  it("asks the database for every word", () => {
    expect(wordFilter("Müller Graz")).toEqual({
      $and: [{ words: { $regex: "^muller" } }, { words: { $regex: "^graz" } }],
    });
    expect(wordFilter("graz", { forgiving: true })?.$and[0]).toMatchObject({
      $or: [
        { words: { $regex: "^graz" } },
        { typoKeys: { $in: ["graz", "raz", "gaz", "grz", "gra"] } },
      ],
    });
    expect(wordFilter(" .*$( ")).toBeNull();
    expect(queryWords("a b c d e f g h i j")).toHaveLength(8);
  });
});
