import { describe, expect, it } from "vitest";
import { EXCHANGE, restoredServices } from "../../builder/exchange";
import { SETUP_PARTS } from "../../builder/setupParts";
import type { ServiceSetup } from "../definition";
import { shippedService, startServices } from "../shipped";

const wallbox = shippedService("wallbox");
const own = {
  ...wallbox,
  isOn: true,
  questionnaire: { formId: "a".repeat(24), starter: "wallbox" },
  requirements: wallbox.requirements.map((entry) => ({
    ...entry,
    picture: "b".repeat(24),
  })),
};
const { out, into } = EXCHANGE.services as {
  out: (setup: ServiceSetup) => ServiceSetup;
  into: (here: ServiceSetup, incoming: ServiceSetup) => ServiceSetup;
};

describe("services for another company", () => {
  it("are part of the package, without questionnaires and pictures", () => {
    expect(SETUP_PARTS.services.inPackage).toBe(true);
    const [sent] = out({ services: [own] }).services;
    expect(sent.questionnaire).toEqual({ formId: "", starter: "wallbox" });
    expect(sent.requirements.length).toBe(own.requirements.length);
    expect(JSON.stringify(sent)).not.toMatch(/a{24}|b{24}/);
  });

  it("come in beside the own ones and overwrite none", () => {
    const here = { services: startServices() };
    const changed = { ...startServices()[0], name: "Anderes PV" };
    const after = into(here, { services: [changed, own] });
    expect(after.services.map(({ name }) => name)).toEqual([
      "Photovoltaik",
      "Wallbox",
    ]);
    // Anybody can write such a file.
    expect(JSON.stringify(after)).not.toMatch(/a{24}|b{24}/);
  });

  it("an older version switches off what came later", () => {
    const after = restoredServices(
      { services: [...startServices(), own] },
      { services: startServices() }
    );
    expect(after.services.map(({ key, isOn }) => [key, isOn])).toEqual([
      ["pv", true],
      ["wallbox", false],
    ]);
  });
});
