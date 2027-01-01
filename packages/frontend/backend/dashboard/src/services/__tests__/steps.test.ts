import { describe, expect, it } from "vitest";
import { EMPTY_SCOPE, type SubmitScope } from "../../templates/scope";
import { normalizeLabel } from "../../templates/normalizeLabel";
import {
  buildStepTemplate,
  STANDARD_TEMPLATE,
} from "../../templates/stepTemplates";
import {
  compareWithSteps,
  planTemplateSteps,
} from "../../templates/templateMatching";
import type { TemplateDefinition } from "../../templates/templateDefinition";
import type { ProjectValues } from "../../builder/valueConditions";
import { emptyService, type Service } from "../definition";
import { shippedService, SHIPPED_KEYS } from "../shipped";
import { SHIPPED_TEMPLATES } from "../shippedTemplates";
import { buildServiceSteps } from "../steps";

const templates = [STANDARD_TEMPLATE, ...Object.values(SHIPPED_TEMPLATES)];
const stepsFor = (
  services: readonly Service[],
  {
    scope = EMPTY_SCOPE,
    values = {},
    all = templates,
  }: {
    scope?: SubmitScope;
    values?: ProjectValues;
    all?: readonly TemplateDefinition[];
  } = {}
) =>
  buildServiceSteps({
    services,
    templates: all,
    standard: STANDARD_TEMPLATE,
    scope,
    values,
  });
const titles = (steps: readonly { title: string }[]) =>
  steps.map(({ title }) => title);
const proposed = (steps: ReturnType<typeof stepsFor>) =>
  steps.filter((step) => step.proposed);

const COMPLETE: SubmitScope = {
  ...EMPTY_SCOPE,
  handover: "ac",
  components: ["paneele", "wechselrichter", "speicher"],
};
const pv = shippedService("pv");
const heatPump = shippedService("waermepumpe");

describe("the steps of one service", () => {
  it("are for Photovoltaik exactly those of the standard Vorlage", () => {
    for (const scope of [
      EMPTY_SCOPE,
      COMPLETE,
      { ...COMPLETE, handover: "paneele" as const, components: [] },
      { ...EMPTY_SCOPE, extraWork: true, specialGround: true },
      { ...EMPTY_SCOPE, advice: "storage" as const },
    ]) {
      const before = buildStepTemplate({ ...scope, values: {} });
      expect(
        stepsFor([pv], { scope }).map(
          ({ services: _services, ...step }) => step
        )
      ).toEqual(before);
    }
  });

  it("follow the answers to its own questions, in any questionnaire", () => {
    const has = (answer: Record<string, unknown>) =>
      titles(proposed(stepsFor([heatPump], { values: { answer } }))).includes(
        "Alte Heizung abbauen"
      );
    expect(has({ gebaeude: "haus" })).toBe(true);
    expect(has({ gebaeude: "neubau" })).toBe(false);
    // Put together with others, the question has the service in front.
    expect(has({ "waermepumpe-gebaeude": "neubau" })).toBe(false);
    expect(has({ "elektro-gebaeude": "neubau" })).toBe(true);
  });

  it("come from the Vorlagen whose condition holds", () => {
    const service: Service = {
      ...emptyService("klima", "Klima"),
      templates: [
        { key: "leistung-klima", when: null },
        {
          key: "leistung-elektro",
          when: {
            from: "answer",
            key: "neue-leitung",
            op: "is",
            value: true,
            words: "",
          },
        },
      ],
    };
    const isThere = (answer: Record<string, unknown>) =>
      titles(stepsFor([service], { values: { answer } })).includes(
        "Elektroarbeiten ausführen"
      );
    expect(isThere({})).toBe(false);
    expect(isThere({ "neue-leitung": true })).toBe(true);
  });

  it("fall back to the standard Vorlage if its own is gone", () => {
    expect(titles(stepsFor([heatPump], { all: [STANDARD_TEMPLATE] }))).toEqual(
      titles(STANDARD_TEMPLATE.steps)
    );
  });
});

describe("the steps of several services", () => {
  const steps = stepsFor([pv, heatPump], { scope: COMPLETE });

  it("have every step once", () => {
    for (const first of SHIPPED_KEYS) {
      for (const second of SHIPPED_KEYS) {
        const both = stepsFor([shippedService(first), shippedService(second)]);
        const labels = titles(both).map(normalizeLabel);
        expect(new Set(labels).size, `${first} + ${second}`).toBe(
          labels.length
        );
        expect(new Set(both.map(({ key }) => key)).size).toBe(both.length);
      }
    }
    expect(
      titles(steps).filter((title) => title === "Besichtigung")
    ).toHaveLength(1);
  });

  it("keep the order of the work of each", () => {
    for (const template of [STANDARD_TEMPLATE, SHIPPED_TEMPLATES.waermepumpe]) {
      const own = titles(template.steps);
      expect(titles(steps).filter((title) => own.includes(title))).toEqual(own);
    }
    const at = (title: string) => titles(steps).indexOf(title);
    expect(at("Heizlast berechnen")).toBeLessThan(at("Angebot"));
    expect(at("Montage")).toBeLessThan(at("Wärmepumpe montieren"));
    expect(at("Wärmepumpe montieren")).toBeLessThan(at("Inbetriebnahme"));
  });

  it("say which service they belong to", () => {
    const of = (title: string) =>
      steps.find((step) => step.title === title)?.services;
    expect(of("Montage")).toEqual(["pv"]);
    expect(of("Wärmepumpe montieren")).toEqual(["waermepumpe"]);
    expect(of("Besichtigung")).toEqual(["pv", "waermepumpe"]);
    // Photovoltaik alone would not need this one here.
    const only = stepsFor([pv, heatPump]).find(
      ({ title }) => title === "Besichtigung"
    );
    expect(only).toMatchObject({ services: ["waermepumpe"], proposed: true });
  });

  it("put the tasks of a common step together, each once", () => {
    const offer = steps.find(({ title }) => title === "Angebot")!;
    const labels = offer.tasks.map(normalizeLabel);
    expect(new Set(labels).size).toBe(labels.length);
    const visit = steps.find(({ title }) => title === "Besichtigung")!;
    expect(visit.tasks).toContain("Montageort und Kabelwege prüfen");
    expect(visit.tasks).toContain(
      "Heizkörper, Vorlauftemperatur und Dämmung ansehen"
    );
    expect(visit.photoTasks).toEqual([
      "Heizraum und Standort des Außengeräts fotografieren",
    ]);
  });

  it("go to their part of the work if nothing else is the same", () => {
    const own = (
      key: string,
      names: [string, number][]
    ): TemplateDefinition => ({
      key,
      name: key,
      description: "",
      isStandard: false,
      steps: names.map(([title, phase]) => ({
        key: normalizeLabel(title),
        title,
        phase,
        when: null,
        tasks: [],
        meaning: "",
        customer: "",
        informCustomer: false,
      })),
    });
    const all = [
      own("eins", [
        ["A0", 0],
        ["A2", 2],
        ["A4", 4],
      ]),
      own("zwei", [
        ["B0", 0],
        ["B2", 2],
        ["B3", 3],
      ]),
    ];
    const of = (key: string): Service => ({
      ...emptyService(key, key),
      templates: [{ key, when: null }],
    });
    expect(titles(stepsFor([of("eins"), of("zwei")], { all }))).toEqual([
      "A0",
      "B0",
      "A2",
      "B2",
      "B3",
      "A4",
    ]);
  });
});

describe("adding a service to a project", () => {
  it("creates only what is missing and touches nothing else", () => {
    const existing = proposed(stepsFor([pv], { scope: COMPLETE })).map(
      ({ title }, index) => ({ title, order: index + 1 })
    );
    const both = stepsFor([pv, heatPump], { scope: COMPLETE });
    const missing = compareWithSteps(both, titles(existing)).filter(
      (step) => !step.exists && step.proposed
    );
    const planned = planTemplateSteps(
      both,
      missing.map(({ key }) => key),
      existing
    );
    expect(titles(planned)).toEqual([
      "Heizlast berechnen",
      "Fundament und Leitungsweg",
      "Alte Heizung abbauen",
      "Wärmepumpe montieren",
    ]);
    expect(planned.every(({ serviceKeys }) => serviceKeys?.[0])).toBe(true);
    // In between, in the order of the work.
    const all = [...existing, ...planned].sort((a, b) => a.order - b.order);
    expect(titles(all).indexOf("Heizlast berechnen")).toBe(
      titles(all).indexOf("Angebot") - 1
    );
    // A second time there is nothing left to do.
    expect(
      planTemplateSteps(
        both,
        both.map(({ key }) => key),
        [...all, ...both.map(({ title }) => ({ title, order: 99 }))]
      )
    ).toEqual([]);
  });
});
