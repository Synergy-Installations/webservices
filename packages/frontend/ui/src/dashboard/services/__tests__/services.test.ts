import { describe, expect, it } from "vitest";
import { emptyService } from "@com.synergy/frontend-backend-dashboard/services/definition";
import { serviceNames, stepServiceNames } from "../projectServices";
import {
  errorsOf,
  moved,
  newRequirement,
  newServiceChoices,
} from "../serviceEditing";

const both = {
  services: [
    { key: "pv", name: "Photovoltaik" },
    { key: "wallbox", name: "Wallbox" },
  ],
};

describe("what a project says about its services", () => {
  it("names them, and nothing while nobody has chosen any", () => {
    expect(serviceNames(both)).toBe("Photovoltaik, Wallbox");
    for (const nothing of [null, undefined, {}, { services: "x" }]) {
      expect(serviceNames(nothing)).toBe("");
    }
  });

  it("says at a step only what tells it apart", () => {
    expect(stepServiceNames(both, { serviceKeys: ["wallbox"] })).toBe(
      "Wallbox"
    );
    expect(stepServiceNames(both, { serviceKeys: ["pv", "wallbox"] })).toBe("");
    expect(stepServiceNames(both, {})).toBe("");
    expect(
      stepServiceNames(
        { services: [both.services[0]] },
        { serviceKeys: ["pv"] }
      )
    ).toBe("");
  });
});

describe("the page „Leistungen“", () => {
  const list = [emptyService("a", "A"), emptyService("b", "B")];

  it("moves one up or down, and never out of the list", () => {
    const keys = (key: string, by: 1 | -1) =>
      moved(list, key, by)
        .map((service) => service.key)
        .join("");
    expect([keys("b", -1), keys("a", -1), keys("b", 1)]).toEqual([
      "ba",
      "ab",
      "ab",
    ]);
  });

  it("offers an empty one, the ready-made ones and copies", () => {
    const choices = newServiceChoices(list, (text) => text);
    expect(choices[0]).toEqual(["empty", "Leer beginnen"]);
    expect(choices).toContainEqual(["new:klima", "Mitgeliefert: Klimaanlage"]);
    expect(choices.at(-1)).toEqual(["copy:b", "Kopie von: B"]);
  });

  it("gives each new requirement an id of its own", () => {
    const first = newRequirement([]);
    const second = newRequirement([first]);
    expect(newRequirement([second]).id).not.toBe(second.id);
    expect(first.id).not.toBe(second.id);
  });

  it("finds the errors of one service", () => {
    expect(
      errorsOf({ "a.name": "fehlt", "ab.name": "x", services: "y" }, "a")
    ).toEqual({ name: "fehlt" });
  });
});
