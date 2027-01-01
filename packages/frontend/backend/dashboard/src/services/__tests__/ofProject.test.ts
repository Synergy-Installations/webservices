import { describe, expect, it } from "vitest";
import {
  readValueCondition,
  conditionHolds,
} from "../../builder/valueConditions";
import { stepText } from "../../templates/stepTexts";
import { emptyService, type Service } from "../definition";
import {
  asSubmitServices,
  capabilitiesOf,
  durationOf,
  measureOf,
  measureText,
  requirementsFor,
  serviceKeysOf,
  servicesOf,
  textForServices,
  valuesForService,
} from "../ofProject";
import { servicesForNewSubmit, titleForNewSubmit } from "../ofNewSubmit";
import { shippedService } from "../shipped";

const pv = { ...shippedService("pv"), isOn: true };
const klima = { ...shippedService("klima"), isOn: true };
const wallbox = { ...shippedService("wallbox"), isOn: true };
const offered = [pv, klima, wallbox];

describe("the services of a project", () => {
  it("are what was chosen, else Photovoltaik if there is one", () => {
    expect(
      servicesOf({ services: [{ key: "pv", name: "PV" }, null, 3] })
    ).toEqual([{ key: "pv", name: "PV" }]);
    expect(servicesOf(null)).toEqual([]);
    expect(serviceKeysOf({}, offered)).toEqual(["pv"]);
    expect(serviceKeysOf({}, [klima])).toEqual([]);
    expect(
      serviceKeysOf({ services: [{ key: "klima", name: "Klima" }] }, offered)
    ).toEqual(["klima"]);
  });

  it("keep the name they had", () => {
    expect(
      asSubmitServices(["pv", "klima", "klima", "fort"], offered, [
        { key: "pv", name: "Solaranlage" },
      ])
    ).toEqual([
      { key: "pv", name: "Solaranlage" },
      { key: "klima", name: "Klimaanlage" },
    ]);
  });
});

describe("the services of a new Anfrage", () => {
  const of = (
    input: Partial<Parameters<typeof servicesForNewSubmit>[0]>,
    services: readonly Service[] = offered
  ) =>
    servicesForNewSubmit(
      { source: "manual", data: {}, ...input } as never,
      services
    ).map(({ key }) => key);

  it("follow from where it comes from", () => {
    expect(of({ source: "funnel" })).toEqual(["pv"]);
    expect(of({ source: "pv-configurator" })).toEqual(["pv"]);
    expect(of({ source: "adviser-heat-pump" })).toEqual([]);
    const own = { ...shippedService("waermepumpe", "heizung"), isOn: true };
    expect(of({ source: "adviser-heat-pump" }, [own])).toEqual(["heizung"]);
    expect(of({ source: "funnel" }, [{ ...pv, isOn: false }])).toEqual([]);
    expect(of({ source: "manual" })).toEqual([]);
    // Switched off: there are none.
    expect(of({ source: "funnel" }, [])).toEqual([]);
  });

  it("are those the office chose, if they are offered", () => {
    expect(of({ serviceKeys: ["wallbox", "pv", "fort"] })).toEqual([
      "pv",
      "wallbox",
    ]);
    expect(of({ source: "funnel", serviceKeys: [] })).toEqual([]);
  });

  it("are those of the questionnaire, or what was picked in it", () => {
    const id = "a".repeat(24);
    const linked = (service: Service) => ({
      ...service,
      questionnaire: { formId: id, starter: "" },
    });
    const data = (answer: unknown) => ({
      auswahl: {
        form: {
          leistungen: {
            questionKey: "leistungen",
            questionKind: "cards",
            selected: { answer },
          },
        },
      },
    });
    const form = { source: "questionnaire", questionnaire: { id } } as never;
    expect(of(form, [pv, linked(klima)])).toEqual(["klima"]);
    // Two behind one questionnaire: nobody guesses.
    expect(of(form, [linked(pv), linked(klima)])).toEqual([]);
    expect(
      of({ ...(form as object), data: data(["wallbox", "klima"]) }, [
        pv,
        klima,
        wallbox,
      ])
    ).toEqual(["klima", "wallbox"]);
    expect(of({ ...(form as object), data: data(["fort"]) })).toEqual([]);

    // „Was brauchen Sie?“ as a name would say nothing.
    const title = "Was brauchen Sie?";
    const named = (answer: unknown, services: { name: string }[]) =>
      titleForNewSubmit(
        { source: "questionnaire", data: data(answer), title },
        services as never
      );
    expect(
      named(["klima", "wallbox"], [{ name: "Klima" }, { name: "Wallbox" }])
    ).toBe("Klima, Wallbox");
    expect(named(["fort"], [])).toBe(title);
    expect(
      titleForNewSubmit({ source: "questionnaire", data: {}, title }, [
        { name: "Klima" },
      ] as never)
    ).toBe(title);
  });
});

describe("what a project needs", () => {
  const of = (services: Service[], answer: Record<string, unknown> = {}) =>
    requirementsFor({ services, values: { answer } });
  const titles = (list: readonly { title: string }[]) =>
    list.map(({ title }) => title);

  it("depends on the answers", () => {
    const roof = "Dach mit dem Zugang";
    expect(titles(of([klima]))).not.toContain(roof);
    expect(titles(of([klima], { aussengeraet: "dach" }))).toContain(roof);
    expect(titles(of([klima], { "klima-aussengeraet": "dach" }))).toContain(
      roof
    );
  });

  it("names the same thing once, for both", () => {
    const both = of([pv, wallbox]);
    const meter = both.filter(({ title }) => title === "Zählerkasten, offen");
    expect(meter).toHaveLength(1);
    expect(meter[0].services.map(({ key }) => key)).toEqual(["pv", "wallbox"]);
    // In the order of the work.
    const phases = both.map(({ phase }) => phase);
    expect(phases).toEqual([...phases].sort((a, b) => a - b));
  });

  it("is needed for the earlier of both, and is a must if one says so", () => {
    const need = (service: string, phase: number, isRequired: boolean) => ({
      ...emptyService(service, service),
      requirements: [
        {
          id: "plan",
          kind: "document" as const,
          title: "Plan",
          hint: service,
          picture: "",
          isRequired,
          from: "customer" as const,
          phase,
          step: service,
          when: null,
        },
      ],
    });
    expect(of([need("a", 2, true), need("b", 1, false)])).toEqual([
      expect.objectContaining({
        phase: 1,
        step: "b",
        isRequired: true,
        hint: "a",
      }),
    ]);
  });
});

describe("how big a job is", () => {
  const range = (selectedValue: unknown) => ({
    data: {
      q: {
        form: {
          f: {
            uid: "interested-products-range-2",
            selected: { selectedValue },
          },
        },
      },
    },
  });

  it("is for Photovoltaik what it always was", () => {
    const measured = measureOf(pv, range("9,8"), {})!;
    expect(measured).toEqual({ label: "Leistung", unit: "kWp", value: 9.8 });
    expect(measureText(measured)).toBe("9,8 kWp");
    expect(measureOf(pv, {}, {})).toMatchObject({ value: null });
    expect(measureText(measureOf(pv, range("0"), {})!)).toBe("");
  });

  it("comes from an answer or an own field for the others", () => {
    expect(measureText(measureOf(klima, {}, { answer: { anzahl: 3 } })!)).toBe(
      "3 Stück"
    );
    expect(
      measureOf(klima, {}, { answer: { anzahl: 1, "klima-anzahl": 4 } })?.value
    ).toBe(4);
    const field: Service = {
      ...klima,
      measure: { label: "Stunden", unit: "h", from: "field", key: "std" },
    };
    expect(measureOf(field, {}, { field: { std: "2,5" } })?.value).toBe(2.5);
    expect(measureOf(emptyService("x", "X"), {}, {})).toBeNull();
  });

  it("says how long it takes, and that it is a guess", () => {
    expect(durationOf(klima, 3)).toEqual({
      hours: 16,
      people: 2,
      isGuess: false,
    });
    expect(durationOf(klima, null)).toEqual({
      hours: 4,
      people: 2,
      isGuess: true,
    });
    // Photovoltaik goes by the rules of the calendar.
    expect(durationOf(pv, 10)).toBeNull();
  });

  it("asks for everything the team has to be able to do, once", () => {
    expect(capabilitiesOf([klima, wallbox])).toEqual([
      "gewerke:elektroinstallation",
      "gewerke:kaeltetechnik",
    ]);
  });
});

describe("what the customer reads", () => {
  const general = stepText("Angebot");

  it("is the text of the service, else the general one", () => {
    expect(textForServices(general, [pv])).toEqual(general);
    const text = textForServices(general, [klima]);
    expect(text.meaning).toBe(klima.phaseTexts[1].meaning);
    expect(text.customer).toBe(general.customer);
    expect(textForServices(general, [pv, klima]).meaning).toBe(text.meaning);
    const own = stepText("Etwas Eigenes");
    expect(textForServices(own, [klima])).toEqual(own);
  });

  it("is that of the service the step belongs to", () => {
    const words = (stepServices: string[]) =>
      textForServices(general, [klima, wallbox], stepServices).meaning;
    expect(words(["wallbox"])).toBe(wallbox.phaseTexts[1].meaning);
    expect(words(["klima", "wallbox"])).toBe(klima.phaseTexts[1].meaning);
  });
});

describe("„Leistung ist …“ as a condition", () => {
  const when = readValueCondition({
    from: "service",
    key: "service",
    op: "is",
    value: "klima",
    words: "„Leistung“ ist Klimaanlage",
  })!;

  it("holds if the project has it", () => {
    expect(when).not.toBeNull();
    expect(
      conditionHolds(when, { service: { service: ["pv", "klima"] } })
    ).toBe(true);
    expect(conditionHolds(when, { service: { service: ["pv"] } })).toBe(false);
    expect(conditionHolds(when, {})).toBe(false);
  });
});

it("leaves the answers as they are if none belong to the service", () => {
  const values = { answer: { anzahl: 1 } };
  expect(valuesForService(values, "klima")).toBe(values);
  expect(valuesForService({}, "klima")).toEqual({});
});
