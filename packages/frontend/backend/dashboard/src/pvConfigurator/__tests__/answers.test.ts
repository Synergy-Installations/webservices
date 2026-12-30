import { describe, expect, it } from "vitest";
import atMessages from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import enMessages from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import { planAnswers, PLAN_FORMS } from "../answers";
import {
  EMPTY_PV_PLAN,
  newPvArea,
  PV_COVERINGS,
  PV_MOUNTS,
  PvArea,
  PvPlan,
} from "../plan";

const area = (changes: Partial<PvArea> = {}): PvArea => ({
  ...newPvArea("area-1", changes.mount),
  areaM2: 60,
  ...changes,
});
const plan = (areas: PvArea[], changes: Partial<PvPlan> = {}): PvPlan => ({
  ...EMPTY_PV_PLAN,
  situation: "house",
  areas,
  ...changes,
});
const answersOf = (value: PvPlan) =>
  Object.fromEntries(
    planAnswers(value).map(({ uid, ...answer }) => [uid, answer])
  );

describe("planAnswers", () => {
  it("answers tilt, roof, power and components", () => {
    const answers = answersOf(
      plan([area({ tilt: 34 })], { size: { kwp: 8.4, storageKwh: 10 } })
    );
    expect(answers).toEqual({
      [PLAN_FORMS.tilt]: { value: 35 },
      [PLAN_FORMS.roof]: { cards: { wärmepumpe: {} } },
      [PLAN_FORMS.power]: { value: 8.4 },
      [PLAN_FORMS.components]: {
        cards: {
          paneele: {},
          wechselrichter: {},
          speicher: { groesse: "10 kWh" },
          unterkonstruktion: {},
        },
      },
    });
  });

  it("names the modules only if the visitor has counted them", () => {
    const modules = area({ mode: "modules", moduleCount: 20, moduleWp: 440 });
    const answers = answersOf(
      plan([modules], { size: { kwp: 8.8, storageKwh: 0 } })
    );
    expect(answers[PLAN_FORMS.moduleCount]).toEqual({ value: 20 });
    expect(answers[PLAN_FORMS.modulePower]).toEqual({ value: 440 });
    expect(answers[PLAN_FORMS.components]).toEqual({
      cards: {
        paneele: { leistung: "440 Wp" },
        wechselrichter: {},
        unterkonstruktion: {},
      },
    });
    expect(answersOf(plan([modules, area()]))).not.toHaveProperty(
      PLAN_FORMS.moduleCount
    );
  });

  it("takes the tilt of the largest area and every kind of roof", () => {
    const answers = answersOf(
      plan([
        area({ areaM2: 20, tilt: 45 }),
        area({ mount: "flat", tilt: 10 }),
        area({ mount: "facade", active: false }),
      ])
    );
    expect(answers[PLAN_FORMS.tilt]).toEqual({ value: 10 });
    expect(answers[PLAN_FORMS.roof]).toEqual({
      cards: { flachdach: {}, wärmepumpe: {} },
    });
  });

  it("has nothing to say without a roof", () => {
    expect(planAnswers(plan([]))).toEqual([]);
  });
});

describe.each([
  ["at-AT", atMessages],
  ["en", enMessages],
])("questionnaire in %s", (_, messages) => {
  const forms: Record<string, any> = Object.assign(
    {},
    ...Object.values(messages.LandingPage.ContactUs.Funnel.questions).map(
      (question: any) => question.form
    )
  );

  it("has every form, card and field the answers refer to", () => {
    const everyRoof = PV_MOUNTS.flatMap((mount) =>
      mount === "pitched"
        ? PV_COVERINGS.map((covering) => area({ covering }))
        : [area({ mount })]
    );
    const modules = area({ mode: "modules", moduleCount: 20 });
    const answers = [
      ...planAnswers(plan(everyRoof, { size: { kwp: 8, storageKwh: 10 } })),
      ...planAnswers(plan([modules])),
    ];
    expect(new Set(answers.map(({ uid }) => uid))).toEqual(
      new Set(Object.values(PLAN_FORMS))
    );
    for (const answer of answers) {
      const form = forms[answer.uid];
      if ("value" in answer) {
        expect(["range", "number"]).toContain(form.type);
        continue;
      }
      expect(form.type).toBe("card-popup");
      for (const [card, fields] of Object.entries(answer.cards)) {
        expect(form.options).toHaveProperty([card]);
        for (const field of Object.keys(fields)) {
          expect(form.options[card].fields).toHaveProperty([field]);
        }
      }
    }
  });
});
