import { describe, expect, it } from "vitest";
import { asWritten } from "../../language/translate";
import { requestEntry } from "../requestWords";

const photo = { title: "Zählerkasten", hint: "Tür offen.", dueDate: null };

describe("a line of the mail about what is needed", () => {
  it("says until when, and what is voluntary", () => {
    expect(requestEntry({ ...photo, dueDate: "2027-01-08" }, asWritten)).toBe(
      "– Zählerkasten (bitte bis 08.01.2027)\n  Tür offen."
    );
    expect(
      requestEntry(
        { ...photo, dueDate: "2027-01-08", isRequired: false },
        asWritten
      )
    ).toBe("– Zählerkasten (freiwillig, bitte bis 08.01.2027)\n  Tür offen.");
    expect(requestEntry({ ...photo, isRequired: true }, asWritten)).toBe(
      "– Zählerkasten\n  Tür offen."
    );
  });
});
