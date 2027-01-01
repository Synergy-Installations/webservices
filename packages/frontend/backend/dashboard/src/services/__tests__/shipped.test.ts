import { describe, expect, it } from "vitest";
import { plainAnswersOfData, buildSubmitData } from "../../forms/submitData";
import { type FormAnswer, checkAnswers } from "../../forms/answers";
import { questionsOf } from "../../forms/definition";
import { formWords } from "../../forms/texts";
import { mayPublish, publishProblems } from "../../forms/publishCheck";
import { parseTemplate } from "../../templates/templateList";
import { normalizeLabel } from "../../templates/normalizeLabel";
import { STANDARD_TEMPLATE } from "../../templates/stepTemplates";
import { TRADE_OPTIONS } from "../capabilities";
import { combineForms } from "../combineForms";
import { parseServiceSetup, type Service } from "../definition";
import { valuesForService } from "../ofProject";
import { SERVICE_QUESTION } from "../ofNewSubmit";
import { SHIPPED_KEYS, shippedService } from "../shipped";
import { SHIPPED_TEMPLATES } from "../shippedTemplates";
import { serviceStarter } from "../starters";

const CONTEXT = {
  privacyUrl: "https://beispiel.example/datenschutz",
  hasMontage: false,
  hasPv: false,
  configurators: {},
};
const all = SHIPPED_KEYS.map((key) => shippedService(key));
const templateOf = (service: Service) =>
  service.templates[0].key
    ? Object.values(SHIPPED_TEMPLATES).find(
        ({ key }) => key === service.templates[0].key
      )!
    : STANDARD_TEMPLATE;

describe.each(all.map((service) => [service.name, service] as const))(
  "the shipped service %s",
  (_name, service) => {
    it("is valid and a draft that is off", () => {
      const parsed = parseServiceSetup({ services: [service] });
      expect(parsed).toEqual({ value: { services: [service] } });
      expect(service).toMatchObject({ isDraft: true, isOn: false });
      expect(service.description).toBeTruthy();
      expect(service.measure.unit).toBeTruthy();
      expect(service.requirements.length).toBeGreaterThan(3);
      const ids = service.requirements.map(({ id }) => id);
      expect(new Set(ids).size).toBe(ids.length);
      const trades = TRADE_OPTIONS.map(({ key }) => key);
      expect(service.capabilities.every((key) => trades.includes(key))).toBe(
        true
      );
    });

    it("has a questionnaire that can go online", () => {
      const definition = serviceStarter(service.questionnaire.starter);
      const problems = publishProblems(definition, CONTEXT);
      expect(problems.filter(({ isBlocking }) => isBlocking)).toEqual([]);
      expect(mayPublish(problems)).toBe(true);
    });

    it("has a Vorlage whose steps and conditions fit", () => {
      const template = templateOf(service);
      const parsed = parseTemplate(template);
      if ("error" in parsed) throw new Error(parsed.error);
      expect(parsed.value.steps.map(({ key }) => key)).toEqual(
        template.steps.map(({ key }) => key)
      );
      const titles = template.steps.map(({ title }) => normalizeLabel(title));
      // A requirement for a step that is not there would never be asked for.
      for (const { step } of service.requirements) {
        if (step) expect(titles).toContain(normalizeLabel(step));
      }
      if (template !== STANDARD_TEMPLATE) {
        expect(
          template.steps.some(({ tasks }) =>
            tasks.some(({ needsPhoto }) => needsPhoto)
          )
        ).toBe(true);
      }
    });

    it("asks only for answers its questionnaire has", () => {
      const definition = serviceStarter(service.questionnaire.starter);
      const questions = new Map(
        questionsOf(definition).map((question) => [question.key, question])
      );
      const conditions = [
        ...service.requirements.map(({ when }) => when),
        ...templateOf(service).steps.flatMap((step) => [
          step.when,
          ...step.tasks.map(({ when }) => when),
        ]),
      ];
      for (const when of conditions) {
        if (!when || typeof when === "string") continue;
        const question = questions.get(when.key);
        expect(question, when.words).toBeTruthy();
        if (question?.options.length) {
          expect(question.options.map(({ key }) => key)).toContain(when.value);
        }
      }
      if (service.measure.from === "answer") {
        expect(questions.get(service.measure.key)?.kind).toBe("number");
      }
    });

    it("says nothing about prices or laws", () => {
      const words = JSON.stringify([
        service,
        templateOf(service),
        serviceStarter(service.questionnaire.starter),
      ]);
      expect(words).not.toMatch(/€|EUR|Euro|Preisliste|Gesetz|§|Pflicht nach/);
    });
  }
);

describe("one questionnaire for all of them", () => {
  const combined = combineForms(
    all.map((service) => ({
      service,
      definition: serviceStarter(service.questionnaire.starter),
    }))
  );
  if ("error" in combined) throw new Error(combined.error);
  const { definition } = combined;
  const questions = questionsOf(definition);

  it("can go online", () => {
    const problems = publishProblems(definition, CONTEXT);
    expect(problems.filter(({ isBlocking }) => isBlocking)).toEqual([]);
  });

  it("asks first what somebody needs, and address and contact once", () => {
    expect(questions[0]).toMatchObject({
      key: SERVICE_QUESTION,
      kind: "cards",
      several: true,
      required: true,
      showIf: null,
    });
    expect(questions[0].options.map(({ key }) => key)).toEqual(SHIPPED_KEYS);
    const count = (test: (question: (typeof questions)[number]) => boolean) =>
      questions.filter(test).length;
    expect(count(({ kind }) => kind === "contact")).toBe(1);
    expect(count(({ coreField }) => coreField === "address")).toBe(1);
    expect(count(({ kind }) => kind === "consent")).toBe(1);
    expect(count(({ coreField }) => coreField === "message")).toBe(1);
    // At the end, for everybody.
    const last = definition.pages[definition.pages.length - 1];
    expect(last.questions.map(({ kind }) => kind)).toEqual([
      "address",
      "contact",
      "text",
      "consent",
    ]);
    expect(last.questions.every(({ showIf }) => !showIf)).toBe(true);
  });

  const answer = (own: Record<string, unknown>) => {
    const answers: Record<string, unknown> = {
      adresse: { street: "Hauptstraße 1", zip: "1010", city: "Wien" },
      "kontakt-daten": {
        name: "Erika Muster",
        email: "erika@beispiel.example",
        phone: "",
      },
      datenschutz: true,
      ...own,
    };
    const checked = checkAnswers(definition, answers, {
      words: formWords("de", {}),
      today: "2030-01-01",
      maxFileMb: 10,
      language: "de",
    });
    if ("errors" in checked) throw new Error(JSON.stringify(checked.errors));
    return checked.value;
  };

  it("shows only the questions of what was chosen", () => {
    const { shown } = answer({
      [SERVICE_QUESTION]: ["wallbox"],
      "wallbox-anzahl": 2,
      "wallbox-stellplatz": "garage",
      // Of another way: does not count.
      "klima-anzahl": 5,
    } satisfies Record<string, FormAnswer>);
    const keys = shown.flatMap((page) => page.questions.map(({ key }) => key));
    expect(keys).toContain("wallbox-anzahl");
    expect(keys.some((key) => key.startsWith("klima-"))).toBe(false);
  });

  it("gives every service its answers back under their own names", () => {
    const checked = answer({
      [SERVICE_QUESTION]: ["wallbox", "klima"],
      "wallbox-anzahl": 2,
      "wallbox-stellplatz": "garage",
      "klima-anzahl": 3,
      "klima-aussengeraet": "dach",
    });
    const values = {
      answer: plainAnswersOfData(buildSubmitData(definition, checked)),
    };
    expect(valuesForService(values, "wallbox").answer).toMatchObject({
      anzahl: 2,
    });
    expect(valuesForService(values, "klima").answer).toMatchObject({
      anzahl: 3,
      aussengeraet: "dach",
    });
  });
});

describe("questionnaires put together", () => {
  const of = (key: string, pages: object[]) => ({
    service: {
      key,
      name: key,
      description: "",
      icon: "haus" as const,
    },
    definition: { pages } as never,
  });

  it("needs something to put together", () => {
    expect(combineForms([])).toHaveProperty("error");
  });

  it("refuses what gets too long", () => {
    const pages = (prefix: string) =>
      Array.from({ length: 16 }, (_, index) => ({
        ...serviceStarter("pv").pages[0],
        key: `${prefix}-${index}`,
        questions: serviceStarter("pv").pages[0].questions.map((question) => ({
          ...question,
          key: `${question.key}-${index}`,
          title: `${prefix} ${question.title} ${index}`,
        })),
      }));
    expect(combineForms([of("a", pages("a")), of("b", pages("b"))])).toEqual({
      error: expect.stringContaining("zu lang"),
    });
  });

  it("asks the same question of two services once", () => {
    const { pages } = serviceStarter("wallbox");
    const combined = combineForms([of("eins", pages), of("zwei", pages)]);
    if ("error" in combined) throw new Error(combined.error);
    const keys = questionsOf(combined.definition).map(({ key }) => key);
    expect(keys).toContain("anzahl");
    expect(keys.filter((key) => key.includes("anzahl"))).toHaveLength(1);
    const anzahl = questionsOf(combined.definition).find(
      ({ key }) => key === "anzahl"
    );
    expect(anzahl?.showIf).toEqual({
      join: "any",
      of: [
        { question: SERVICE_QUESTION, op: "is", value: "eins" },
        { question: SERVICE_QUESTION, op: "is", value: "zwei" },
      ],
    });
  });
});
