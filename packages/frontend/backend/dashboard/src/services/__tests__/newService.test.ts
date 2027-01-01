import { describe, expect, it } from "vitest";
import { emptyService } from "../definition";
import { EMPTY, serviceFrom, withKeys } from "../newService";
import { startServices } from "../shipped";

const own = {
  ...emptyService("klima", "Klima"),
  isOn: true,
  description: "Kühle Räume",
  questionnaire: { formId: "a".repeat(24), starter: "klima" },
};

describe("a new service", () => {
  it("is switched off and has a name and a key nobody has", () => {
    const services = [...startServices(), own];
    for (const choice of [EMPTY, "new:klima", "new:pv", "copy:klima", "x"]) {
      const made = serviceFrom(choice, services, "Neue Leistung");
      expect([choice, made.isOn]).toEqual([choice, false]);
      expect(services.map(({ key }) => key)).not.toContain(made.key);
      expect(services.map(({ name }) => name)).not.toContain(made.name);
    }
  });

  it("begins with what was chosen", () => {
    expect(serviceFrom("new:wallbox", [], "Neu")).toMatchObject({
      key: "wallbox",
      name: "Wallbox",
      origin: "wallbox",
      isDraft: true,
    });
    // A copy is another service, so it gets a questionnaire of its own.
    expect(serviceFrom("copy:klima", [own], "Neu")).toMatchObject({
      name: "Klima 2",
      description: "Kühle Räume",
      questionnaire: { formId: "", starter: "klima" },
    });
    expect(serviceFrom(EMPTY, [], "Neu")).toEqual(emptyService("neu", "Neu"));
  });
});

describe("the key of a service", () => {
  it("comes from the name at the first saving and then stays", () => {
    const made = { ...serviceFrom(EMPTY, [own], "Neu"), name: "Pool & Teich" };
    const [first, second] = withKeys([own, made], [own]);
    expect([first.key, second.key]).toEqual(["klima", "pool-teich"]);
    const renamed = { ...second, name: "Schwimmbad" };
    expect(withKeys([first, renamed], [first, second])[1].key).toBe(
      "pool-teich"
    );
  });

  it("is never the one of a service that is deleted in the same go", () => {
    const again = emptyService("x", "Klima");
    expect(withKeys([again], [own])[0].key).toBe("klima-2");
  });
});
