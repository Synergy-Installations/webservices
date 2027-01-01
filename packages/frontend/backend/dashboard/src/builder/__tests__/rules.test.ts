import { describe, expect, it } from "vitest";
import {
  ACTION_KINDS,
  allApply,
  parseRuleSetup,
  readRuleSetup,
  type Rule,
  type RuleCondition,
  type RuleFacts,
  ruleChanges,
  rulesForOthers,
  ruleWords,
  withSince,
} from "../rules";

const ANNA = "0000000000000000000000a1";
const rule = (changes: Partial<Rule> = {}): Rule => ({
  id: "nachfassen",
  name: "Nachfassen",
  isOn: true,
  trigger: { kind: "after", event: "offerSent", days: 5 },
  conditions: [{ kind: "offerAnswered", is: false }],
  actions: [{ kind: "task", title: "Kunden anrufen", needsPhoto: false }],
  since: null,
  ...changes,
});
const errorsOf = (changes: Partial<Rule>) => {
  const answer = parseRuleSetup({ rules: [rule(changes)] });
  return "errors" in answer ? answer.errors : null;
};
const facts = (changes: Partial<RuleFacts> = {}): RuleFacts => ({
  source: "funnel",
  stepTitle: "Angebot",
  serviceKeys: ["pv"],
  kWp: 10,
  amountCents: 1_200_000,
  offerAnswered: false,
  personIds: [ANNA],
  values: {},
  ...changes,
});

describe("what a rule can be", () => {
  it("releases nothing, deletes nothing, gives nobody rights", () => {
    // Adding an action here is a decision, not a detail.
    expect(Object.keys(ACTION_KINDS).sort()).toEqual([
      "addPerson",
      "mail",
      "nextStep",
      "notify",
      "request",
      "setField",
      "task",
      "template",
    ]);
    const answer = parseRuleSetup({
      rules: [
        { ...rule(), actions: [{ kind: "releaseOffer" }, { kind: "delete" }] },
      ],
    });
    expect(answer).toHaveProperty(["errors", "nachfassen.actions"]);
  });

  it("a mail to customers has to be confirmed", () => {
    const mail = {
      kind: "mail" as const,
      to: "customer" as const,
      personId: "",
      subject: "Ihr Angebot",
      body: "Hallo {{kunde.name}}, haben Sie Fragen?",
      confirmed: false,
    };
    expect(errorsOf({ actions: [mail] })?.["nachfassen.actions.0"]).toContain(
      "bestätigen"
    );
    expect(errorsOf({ actions: [{ ...mail, confirmed: true }] })).toBeNull();
    expect(errorsOf({ actions: [{ ...mail, to: "office" }] })).toBeNull();
    expect(
      errorsOf({ actions: [{ ...mail, to: "office", body: "{{kunde.iban}}" }] })
    ).toHaveProperty(["nachfassen.actions.0"]);
  });

  it("names what is missing, but only in a rule that is on", () => {
    const unfinished: Partial<Rule> = {
      trigger: { kind: "after", event: "offerSent", days: 0 },
      conditions: [{ kind: "person", is: true, personId: "" }],
      actions: [{ kind: "addPerson", personId: "" }],
    };
    expect(Object.keys(errorsOf(unfinished) ?? {})).toEqual([
      "nachfassen.trigger",
      "nachfassen.conditions.0",
      "nachfassen.actions.0",
    ]);
    expect(errorsOf({ ...unfinished, isOn: false })).toBeNull();
    // Stored like this it stays, and does not run.
    expect(readRuleSetup({ rules: [rule(unfinished)] }).rules[0].isOn).toBe(
      false
    );
  });

  it("without a project there is nothing to put a task into", () => {
    const trigger = { kind: "weekly", weekday: 1, each: "company" } as const;
    expect(errorsOf({ trigger, conditions: [] })).toHaveProperty([
      "nachfassen.actions.0",
    ]);
    expect(
      errorsOf({
        trigger,
        conditions: [],
        actions: [
          { kind: "notify", to: "office", personId: "", text: "Lager prüfen" },
        ],
      })
    ).toBeNull();
  });
});

describe("conditions", () => {
  const check = (condition: RuleCondition, changes?: Partial<RuleFacts>) =>
    allApply({ conditions: [condition] }, facts(changes));

  it.each<[RuleCondition, Partial<RuleFacts>, boolean]>([
    [{ kind: "source", sources: ["funnel", "manual"] }, {}, true],
    [{ kind: "source", sources: ["manual"] }, {}, false],
    [{ kind: "step", is: true, title: " angebot " }, {}, true],
    [{ kind: "step", is: false, title: "Angebot" }, {}, false],
    [{ kind: "power", op: "min", value: 10 }, {}, true],
    [{ kind: "power", op: "max", value: 9.5 }, {}, false],
    // Not known is not small.
    [{ kind: "power", op: "max", value: 20 }, { kWp: 0 }, false],
    [{ kind: "service", is: true, service: "pv" }, {}, true],
    [{ kind: "service", is: false, service: "pv" }, {}, false],
    [
      { kind: "service", is: true, service: "klima" },
      { serviceKeys: ["pv", "klima"] },
      true,
    ],
    [{ kind: "amount", op: "min", cents: 1_000_000 }, {}, true],
    [
      { kind: "amount", op: "max", cents: 9_000_000 },
      { amountCents: null },
      false,
    ],
    [{ kind: "offerAnswered", is: false }, {}, true],
    [{ kind: "person", is: true, personId: ANNA }, {}, true],
    [{ kind: "person", is: false, personId: ANNA }, {}, false],
  ])("%j", (condition, changes, expected) => {
    expect(check(condition, changes)).toBe(expected);
  });

  it.each([
    ["is", "Flachdach", "flachdach", true],
    ["isNot", "Flachdach", "flachdach", false],
    ["is", true, true, true],
    ["is", undefined, true, false],
    ["is", ["a", "b"], "b", true],
    ["isNot", ["a"], "b", true],
    ["filled", "", null, false],
    ["empty", [], null, true],
    ["min", 12, "12", true],
    ["max", 12, 11.5, false],
    ["max", undefined, 11.5, false],
    ["min", "2027-03-05", "2027-03-01", true],
    ["max", "2027-03-05", "2027-03-01", false],
  ] as const)("own field %s: %j and %j", (op, stored, value, expected) => {
    expect(
      check(
        { kind: "field", fieldId: "dach", op, value },
        { values: { dach: stored } }
      )
    ).toBe(expected);
  });
});

describe("saving", () => {
  const now = new Date("2027-03-01T08:00:00Z");
  const later = new Date("2027-03-02T08:00:00Z");
  const setup = (...rules: Rule[]) => ({ rules });

  it("a rule counts from when it was switched on", () => {
    const first = withSince(setup(), setup(rule()), now);
    expect(first.rules[0].since).toBe(now.toISOString());
    // Another text: still the same rule.
    const renamed = withSince(first, setup(rule({ name: "Neu" })), later);
    expect(renamed.rules[0].since).toBe(now.toISOString());
    const other = withSince(
      first,
      setup(rule({ trigger: { kind: "event", event: "offerSent" } })),
      later
    );
    expect(other.rules[0].since).toBe(later.toISOString());
    const off = withSince(first, setup(rule({ isOn: false })), later);
    expect(off.rules[0].since).toBeNull();
    expect(withSince(off, setup(rule()), later).rules[0].since).toBe(
      later.toISOString()
    );
  });

  it("reads as a sentence", () => {
    expect(ruleWords(rule())).toBe(
      "5 Tage nach „Angebot gesendet“, wenn das Angebot ist noch nicht beantwortet: Aufgabe anlegen: „Kunden anrufen“."
    );
    expect(
      ruleChanges(setup(rule()), setup(rule({ isOn: false }))).map(
        ({ key, after }) => [key, after]
      )
    ).toEqual([["Regel „Nachfassen“: eingeschaltet", false]]);
    expect(ruleChanges(setup(rule()), setup())).toHaveLength(1);
  });

  it("goes to other companies without people and switched off", () => {
    const [other] = rulesForOthers(
      setup(
        rule({
          conditions: [{ kind: "person", is: true, personId: ANNA }],
          actions: [
            { kind: "addPerson", personId: ANNA },
            {
              kind: "mail",
              to: "customer",
              personId: "",
              subject: "a",
              body: "b",
              confirmed: true,
            },
          ],
        })
      )
    ).rules;
    expect(other.isOn).toBe(false);
    expect(JSON.stringify(other)).not.toContain(ANNA);
    expect(other.actions[1]).toMatchObject({ confirmed: false });
  });
});
