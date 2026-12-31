import { describe, expect, it } from "vitest";
import {
  parsePvOptions,
  type PvOptions,
  STANDARD_PV_OPTIONS,
} from "../../../../../../backend/dashboard/src/pvConfigurator/options";
import { draftOf, newExtra, newModule, typedOptions } from "../optionsDraft";

const basis = { source: "Muster", assumed: false, asOf: "2027-01-01" };
const options: PvOptions = {
  ...STANDARD_PV_OPTIONS,
  countries: ["AT", "DE"],
  regions: ["AT-8", "DE-88"],
  modules: [{ key: "a", name: "Modul", wp: 440 }],
  extras: [
    {
      key: "x",
      name: "Ladestation",
      text: "",
      price: { value: 125_050, ...basis },
    },
    { key: "y", name: "Prüfung", text: "", price: null },
  ],
  assumptions: {
    ...STANDARD_PV_OPTIONS.assumptions,
    purchaseCt: { value: 30, ...basis },
  },
};

describe("the draft of a PV-Konfigurator", () => {
  it("is the same again when nothing was changed", () => {
    const draft = draftOf(options);
    expect(draft.regions).toBe("8, DE 88");
    expect(draft.extras[0].price?.euros).toBe("1250,50");
    expect(parsePvOptions(typedOptions(draft), "2027-01-10")).toEqual({
      value: options,
    });
  });

  it("does not take a price nobody can read", () => {
    const draft = draftOf(options);
    draft.extras[0].price!.euros = "viel";
    expect(parsePvOptions(typedOptions(draft), "2027-01-10")).toEqual({
      errors: { "extras.0.price": expect.any(String) },
    });
  });

  it("starts new entries empty, each with its own key", () => {
    const first = newModule([]);
    expect(newModule([first]).key).not.toBe(first.key);
    expect(newExtra([]).price).toBeNull();
  });
});
