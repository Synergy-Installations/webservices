import { describe, expect, it } from "vitest";
import {
  emptyService,
  parseServiceSetup,
  readService,
  serviceChanges,
  serviceKeyFor,
  type ServiceRequirement,
} from "../definition";
import { readServiceSetup, shippedService } from "../shipped";

const klima = { ...emptyService("klima", "Klimaanlagen"), isOn: true };
const photo: ServiceRequirement = {
  id: "raum",
  kind: "photo",
  title: "Raum",
  hint: "",
  picture: "",
  isRequired: true,
  from: "customer",
  phase: 0,
  step: "",
  when: null,
};

const valueOf = (body: unknown) => {
  const parsed = parseServiceSetup(body);
  if ("errors" in parsed) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
};
const errorsOf = (body: unknown) => {
  const parsed = parseServiceSetup(body);
  return "errors" in parsed ? parsed.errors : {};
};

describe("what a company offers", () => {
  it("starts with Photovoltaik, working as before, as a draft", () => {
    for (const nothing of [null, undefined, {}, "x"]) {
      const { services } = readServiceSetup(nothing);
      expect(services.map(({ key, isOn, isDraft }) => [key, isOn, isDraft]))
        // A company that emptied its list keeps it empty.
        .toEqual([["pv", true, true]]);
      expect(services[0].templates).toEqual([{ key: "", when: null }]);
    }
    expect(readServiceSetup({ services: [] }).services).toEqual([]);
  });

  it("stores and reads the same", () => {
    const setup = { services: [klima, shippedService("waermepumpe")] };
    expect(valueOf(setup)).toEqual(setup);
    expect(readServiceSetup(JSON.parse(JSON.stringify(setup)))).toEqual(setup);
  });

  it("leaves out what does not fit any more, without failing", () => {
    expect(readService(null)).toBeNull();
    expect(readService({ key: "Klima!", name: "Klima" })).toBeNull();
    const read = readService({
      key: "klima",
      name: " Klima ",
      icon: "gibtsnicht",
      templates: [{ key: "Ä" }, { key: "x" }, { key: "x" }],
      requirements: [
        { title: "" },
        { title: "Raum", phase: 99, from: "jemand", picture: "../x" },
        { title: "Raum" },
      ],
      measure: { label: "Größe", unit: "m²", from: "core", key: "name" },
      duration: { baseHours: -3, hoursPerUnit: "2,5", people: 0 },
      capabilities: ["gewerke:hydraulik", "falsch", "gewerke:hydraulik"],
      phaseTexts: [{ meaning: "Wir sehen uns das an." }],
    })!;
    expect(read.icon).toBe("werkzeug");
    expect(read.templates).toEqual([{ key: "x", when: null }]);
    expect(read.requirements.map(({ id }) => id)).toEqual(["raum", "raum-2"]);
    expect(read.requirements[0]).toMatchObject({
      phase: 0,
      from: "customer",
      picture: "",
    });
    // „Name des Kunden“ is no number.
    expect(read.measure).toMatchObject({ from: "none", key: "" });
    expect(read.duration).toEqual({
      baseHours: 0,
      hoursPerUnit: 2.5,
      people: 1,
    });
    expect(read.capabilities).toEqual(["gewerke:hydraulik"]);
    expect(read.phaseTexts).toHaveLength(5);
  });

  it("says what is missing", () => {
    expect(errorsOf(null).services).toBeTruthy();
    expect(errorsOf({ services: [klima, klima] }).services).toBeTruthy();
    expect(
      errorsOf({ services: [{ ...klima, name: " " }] })["klima.name"]
    ).toBeTruthy();
    expect(
      errorsOf({
        services: [klima, { ...klima, key: "zwei", name: "KLIMAANLAGEN" }],
      })["zwei.name"]
    ).toBe("Diesen Namen gibt es schon.");
    expect(
      errorsOf({
        services: [{ ...klima, requirements: [{ ...photo, title: "" }] }],
      })["klima.requirements"]
    ).toBeTruthy();
    // A condition nobody has finished.
    const open = { from: "answer", key: "", op: "is", value: null, words: "" };
    expect(
      errorsOf({
        services: [{ ...klima, requirements: [{ ...photo, when: open }] }],
      })["klima.requirements"]
    ).toContain("Bedingung");
    expect(
      errorsOf({
        services: [{ ...klima, templates: [{ key: "", when: open }] }],
      })["klima.templates"]
    ).toBeTruthy();
  });

  it("makes keys that are free", () => {
    expect(serviceKeyFor("Wärmepumpe & Klima", [])).toBe("waermepumpe-klima");
    expect(serviceKeyFor("PV", ["pv", "pv-2"])).toBe("pv-3");
    expect(serviceKeyFor("!!!", [])).toBe("leistung");
    expect(serviceKeyFor("x".repeat(80), []).length).toBeLessThanOrEqual(40);
  });

  it("names every change for the Änderungsprotokoll", () => {
    const before = { services: [klima, emptyService("dach", "Dach")] };
    const after = {
      services: [
        emptyService("neu", "Neu"),
        {
          ...klima,
          isOn: false,
          requirements: [photo],
          measure: { label: "Geräte", unit: "Stück", from: "none", key: "" },
        },
      ],
    } as typeof before;
    const changes = serviceChanges(before, after, []);
    expect(changes.map(({ key }) => key)).toEqual([
      "Neu",
      "Klimaanlagen: Eingeschaltet",
      "Klimaanlagen: Anforderungen",
      "Klimaanlagen: Kennzahl",
      "Dach",
    ]);
    expect(changes[1]).toMatchObject({ before: "ja", after: "nein" });
    expect(changes[2].after).toBe("Foto: Raum, Kunde, Anfrage, Pflicht");
    expect(serviceChanges(before, before, [])).toEqual([]);
    expect(
      serviceChanges(before, { services: [...before.services].reverse() }, [])
    ).toEqual([
      {
        key: "Reihenfolge",
        before: "Klimaanlagen; Dach",
        after: "Dach; Klimaanlagen",
      },
    ]);
    // Only the hint: no line of its own, but said.
    const with1 = { services: [{ ...klima, requirements: [photo] }] };
    const with2 = {
      services: [{ ...klima, requirements: [{ ...photo, hint: "Von vorne" }] }],
    };
    expect(serviceChanges(with1, with2, []).map(({ key }) => key)).toEqual([
      "Klimaanlagen: Hinweise und Beispielbilder",
    ]);
  });
});
