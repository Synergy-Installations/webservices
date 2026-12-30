import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import german from "../../../../shared/internationalization/messages/at-AT.json";
import english from "../../../../shared/internationalization/messages/en.json";
import {
  adviserOfficeMail,
  adviserSubmitTitle,
  adviserVisitorMail,
} from "@com.synergy/frontend-backend-dashboard/adviser/mail";
import {
  type AdviserAnswers,
  nextQuestion,
  QUESTION_KEYS,
  questionOf,
  UNSURE,
} from "@com.synergy/frontend-backend-dashboard/adviser/questions";
import {
  type AdviserRequest,
  estimateFor,
  parseAdviserRequest,
  ratesFrom,
} from "@com.synergy/frontend-backend-dashboard/adviser/result";
import {
  adviserFormats,
  basisText,
  requestRows,
  sourceText,
  type Translate,
  unitOf,
} from "@com.synergy/frontend-backend-dashboard/adviser/summary";
import {
  ADVISER_BUILDINGS,
  ADVISER_PRODUCTS,
  ADVISER_TOPICS,
  type AdviserBuilding,
  type AdviserProduct,
  goalsOf,
} from "@com.synergy/frontend-backend-dashboard/adviser/topics";

/** The real texts of the website, so a missing one fails the test. */
const textsIn = (locale: string): Translate =>
  createTranslator({
    locale,
    messages: (locale === "en" ? english : german) as Record<string, any>,
    namespace: "LandingPage.Adviser",
    onError: (error) => {
      throw error;
    },
  }) as Translate;

/** A finished case; whatever is not given is „Weiß ich nicht“. */
function requestOf(
  product: AdviserProduct,
  given: AdviserAnswers = {},
  building: AdviserBuilding = "house"
): AdviserRequest {
  const answers = { ...given };
  let open = nextQuestion(product, building, answers);
  while (open) {
    answers[open] = UNSURE;
    open = nextQuestion(product, building, answers);
  }
  const request = parseAdviserRequest({
    version: 1,
    topic: "unsure",
    building,
    product,
    answers,
    rates: ratesFrom(null, null),
  });
  if (!request) throw new Error("No valid request");
  return request;
}

/** Cases that together show every figure, hint, measure and reason. */
const REQUESTS: AdviserRequest[] = [
  ...ADVISER_PRODUCTS.map((product) => requestOf(product)),
  requestOf("heat-pump", { heating: "gas", fuelUse: 30000, livingArea: 100 }),
  requestOf("heat-pump", { heating: "oil", emission: "floor" }, "row"),
  ...["wood", "electric", "district"].map((otherHeating) =>
    requestOf("heat-pump", { heating: "other", otherHeating, fuelUse: 4000 })
  ),
  requestOf("heat-pump", { special: "monument" }),
  requestOf("heat-pump", { special: "damage" }),
  requestOf("heat-pump", {}, "apartments"),
  requestOf("heat-pump", {}, "business"),
  requestOf("storage", { pvKwp: 90 }),
  requestOf("storage", { pvKwp: 1, powerUse: 6000, pvAge: "old" }),
  requestOf("renovation", { done: ["roof", "walls"] }, "apartments"),
  requestOf("renovation", { constructionYear: 2010 }),
  requestOf("tariff", { shiftable: "big", smartMeter: "yes" }),
  requestOf("tariff", { shiftable: "little", smartMeter: "no" }),
];

describe.each(["at-AT", "en"])("texts in %s", (locale) => {
  const t = textsIn(locale);
  const f = adviserFormats(locale);

  it("exist for every topic, building, way and question", () => {
    for (const topic of ADVISER_TOPICS) {
      expect(t(`topics.${topic}.title`)).toBeTruthy();
      expect(t(`topics.${topic}.text`)).toBeTruthy();
    }
    for (const topic of ["costs", "unsure"] as const) {
      expect(t(`path.${topic}.title`)).toBeTruthy();
      for (const goal of goalsOf(topic, [...ADVISER_PRODUCTS, "pv"])) {
        expect(t(`goals.${topic}.${goal}.title`)).toBeTruthy();
        expect(t(`goals.${topic}.${goal}.text`)).toBeTruthy();
      }
    }
    for (const building of ADVISER_BUILDINGS) t(`buildings.${building}`);
    for (const key of QUESTION_KEYS) {
      const question = questionOf(key);
      t(`questions.${key}.title`);
      t(`questions.${key}.short`);
      t(`questions.${key}.why`);
      if (question.kind === "number") {
        for (const heating of ["gas", "oil", "wood"]) {
          const unit = unitOf(key, { heating });
          if (unit) t(`units.${unit}`);
        }
        if (key !== "fuelUse") t(`questions.${key}.hint`);
      } else {
        question.options.map((option) =>
          t(`questions.${key}.options.${option}`)
        );
        // At most three ways, then „Weiß ich nicht“.
        expect(question.options.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("exist for every estimate, down to the sources", () => {
    for (const request of REQUESTS) {
      const { understood, estimate } = requestRows(request, t, f);
      for (const { label, value } of [...understood, ...estimate]) {
        expect(label && value).toBeTruthy();
        expect(value).not.toMatch(/undefined|NaN|\{|Infinity/);
      }
      const result = estimateFor(request, request.rates);
      if ("reason" in result) continue;
      const bases = [
        ...result.bases,
        ...result.figures.flatMap((figure) => {
          t(`figures.${figure.key}.text`);
          return figure.bases;
        }),
      ];
      for (const basis of bases) {
        expect(basisText(basis, t, f)).not.toMatch(/undefined|NaN|\{/);
        expect(sourceText(basis, t, f)).toMatch(/20\d\d/);
      }
      result.hints.forEach(({ key }) => t(`hints.${key}`));
      result.measures.forEach(({ key }) => t(`measures.${key}.text`));
    }
  });

  it("build the e-mail for the visitor, without anything typed freely", () => {
    for (const request of REQUESTS) {
      const mail = adviserVisitorMail({ request, submitId: "abc" }, t, locale);
      expect(mail.html).toContain(
        `<html lang="${locale.slice(0, 2)}"`.replace("at", "de")
      );
      expect(mail.text).toContain("dashboard/submits/abc");
    }
  });
});

describe("e-mail for the office", () => {
  it("has the contact, the answers and what the website showed", () => {
    const t = textsIn("at-AT");
    const request = requestOf("storage", { pvKwp: 8, powerUse: 4000 });
    const mail = adviserOfficeMail(
      {
        request,
        submitId: "abc",
        contact: {
          name: "Erika <b>Muster</b>",
          email: "erika@example.com",
          phone: "0123456",
          address: "",
          message: "",
        },
      },
      t
    );
    expect(adviserSubmitTitle(request, t)).toBe(
      "Energieberater: Stromspeicher"
    );
    expect(mail.subject).toContain("Stromspeicher");
    expect(mail.html).toContain("Erika &lt;b&gt;Muster&lt;/b&gt;");
    expect(mail.text).toContain("Photovoltaikanlage: 8 kWp");
    expect(mail.text).toContain("Sinnvolle Größe: 4 bis 6 kWh");
  });
});
