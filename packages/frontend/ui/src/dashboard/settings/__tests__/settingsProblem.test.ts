import { describe, expect, it } from "vitest";
import { FIELDS_WRONG, stillWrong } from "../settingsProblem";

describe("what stays marked after a change", () => {
  const problem = {
    message: FIELDS_WRONG,
    fields: { name: "Bitte eintragen.", "ablauf.mail": "Bitte bestätigen." },
  };

  it("is only what is still wrong", () => {
    expect(stillWrong(problem, { name: "Zu lang." })).toEqual({
      message: FIELDS_WRONG,
      fields: { name: "Zu lang." },
    });
    expect(stillWrong(problem, {})).toBeNull();
  });

  it("is nothing that was never said", () => {
    expect(stillWrong(problem, { other: "Bitte eintragen." })).toBeNull();
  });
});
