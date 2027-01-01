import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import messages from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import {
  forVisitors,
  type QuestionnaireDefinition,
  questionsOf,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  addPage,
  addQuestion,
} from "@com.synergy/frontend-backend-dashboard/forms/edit";
import {
  KIND_KEYS,
  QUESTION_KINDS,
} from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import { publishProblems } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import {
  STARTER_KEYS,
  starterDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/starters";
import { formWords } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import {
  newPlan,
  type PvOptions,
  shownPvOptions,
  STANDARD_PV_OPTIONS,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import {
  newPvArea,
  type PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { QuestionsPart } from "@com.synergy/frontend-ui/forms/QuestionsPart";
import { FormRunner } from "@com.synergy/frontend-ui/ownForms/FormRunner";
import { PagePreview } from "@com.synergy/frontend-ui/ownForms/PagePreview";
import { PvField } from "@com.synergy/frontend-ui/ownForms/PvField";
import { PvConfigurator } from "../../../../../../packages/frontend/ui/src/pvConfigurator/PvConfigurator";
import { PvSetupProvider } from "../../../../../../packages/frontend/ui/src/pvConfigurator/setup";
import type { PvStep } from "../../../../../../packages/frontend/ui/src/pvConfigurator/steps";

const COMPANY = {
  name: "Dach Muster GmbH",
  logo: "",
  color: "#335577",
  privacyUrl: "https://www.example.com/datenschutz",
  saysFilesStay: false,
};
const TODAY = "2027-03-01";

const ALL_TEXTS = messages as unknown as AbstractIntlMessages;

/** Links and the PV-Konfigurator know the language from the page. */
const IN_GERMAN = {
  locale: "at-AT",
  timeZone: "Europe/Vienna",
  messages: ALL_TEXTS,
} as ComponentProps<typeof NextIntlClientProvider>;
const inGerman = (view: ReactElement): string =>
  renderToStaticMarkup(createElement(NextIntlClientProvider, IN_GERMAN, view));

/** One page with a question of every kind. */
const everything = (): QuestionnaireDefinition => {
  const { definition, key } = addPage(starterDefinition(null));
  return KIND_KEYS.filter((kind) => kind !== "contact").reduce(
    (made, kind) => addQuestion(made, key, kind).definition,
    { ...definition, title: "Alle Fragen" }
  );
};

describe("a questionnaire on the page", () => {
  it.each(STARTER_KEYS)("shows the first page of „%s“", (key) => {
    const definition = starterDefinition(key);
    const html = renderToStaticMarkup(
      createElement(FormRunner, {
        definition: forVisitors(definition),
        company: COMPANY,
        today: TODAY,
        maxFileMb: 10,
        server: null,
      })
    );
    expect(html).toContain(definition.title);
    expect(html).toContain("Dach Muster GmbH");
    expect(html).toContain(definition.pages[0].questions[0].title);
    expect(html).toContain(COMPANY.privacyUrl);
  });

  it("shows every kind of question in the preview, labelled", () => {
    const definition = everything();
    const page = definition.pages.at(-1)!;
    const html = renderToStaticMarkup(
      createElement(PagePreview, {
        definition: forVisitors(definition),
        page: page.key,
        marked: null,
        company: COMPANY,
        today: TODAY,
        conditionText: () => "",
      })
    );
    for (const { title } of page.questions.filter((entry) => entry.title)) {
      expect(html).toContain(title);
    }
    // Every field somebody can type into has its label.
    const ids = Array.from(
      html.matchAll(/<label for="([^"]+)"/g),
      ([, id]) => id
    );
    ids.forEach((id) => expect(html).toContain(`id="${id}"`));
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("files that stay (%s) are announced below the question", (stay, count) => {
    const definition = everything();
    const html = renderToStaticMarkup(
      createElement(PagePreview, {
        definition: forVisitors(definition),
        page: definition.pages.at(-1)!.key,
        marked: null,
        company: { ...COMPANY, saysFilesStay: stay },
        today: TODAY,
        conditionText: () => "",
      })
    );
    const words = formWords(definition.language, definition.buttons);
    expect(html.split(words("filesStay")).length - 1).toBe(count);
  });
});

describe("the list in the editor", () => {
  it("opens the settings of every kind", () => {
    const definition = everything();
    const page = definition.pages.at(-1)!;
    for (const question of page.questions) {
      const html = inGerman(
        createElement(QuestionsPart, {
          definition: definition,
          place: { page: page.key, question: question.key, isOpen: true },
          problems: publishProblems(definition, {
            privacyUrl: "",
            hasMontage: true,
            hasPv: true,
            configurators: {},
          }),
          hiddenKinds: [],
          configurators: {},
          onPlace: () => {},
          onChange: () => {},
          onDelete: () => {},
        })
      );
      expect(html, QUESTION_KINDS[question.kind].label).toContain(
        `id="open-${question.key}" aria-expanded="true"`
      );
      expect(html).toContain("Nur zeigen, wenn");
    }
  });

  it("shows conditions in words", () => {
    const definition = starterDefinition("pv");
    const conditional = questionsOf(definition).find(({ showIf }) => showIf);
    expect(conditional).toBeDefined();
    const html = renderToStaticMarkup(
      createElement(QuestionsPart, {
        definition: definition,
        place: { page: definition.pages[0].key, question: null, isOpen: true },
        problems: [],
        hiddenKinds: ["montage", "pv"],
        configurators: {},
        onPlace: () => {},
        onChange: () => {},
        onDelete: () => {},
      })
    );
    expect(html).toContain("nur, wenn „");
    expect(html).not.toContain("gelöschte Frage");
  });
});

describe("the PV-Konfigurator of a company", () => {
  const basis = { source: "Netz Muster", assumed: true, asOf: "2027-01-01" };
  const options: PvOptions = {
    ...STANDARD_PV_OPTIONS,
    countries: ["DE", "AT"],
    regions: ["DE-88"],
    modules: [
      { key: "a", name: "Modul Eins", wp: 440 },
      { key: "b", name: "Modul Zwei", wp: 500 },
    ],
    storage: { isOffered: true, sizes: [5, 10] },
    extras: [{ key: "box", name: "Ladestation", text: "11 kW", price: null }],
    assumptions: {
      ...STANDARD_PV_OPTIONS.assumptions,
      purchaseCt: { value: 33, ...basis },
    },
    texts: { ...STANDARD_PV_OPTIONS.texts, building: "Willkommen bei uns." },
  };
  const shown = shownPvOptions("haus", "Haus", options);
  const plan: PvPlan = {
    ...newPlan(shown),
    situation: "house",
    postalCode: "10115",
    areas: [{ ...newPvArea("area-1"), mode: "area", areaM2: 60 }],
    size: { kwp: 5, storageKwh: 5 },
  };
  const step = (name: PvStep, setup: typeof shown | null, own = plan) =>
    inGerman(
      createElement(
        PvSetupProvider,
        {
          value: {
            options: setup,
            askPrices: () => Promise.reject(new Error("not here")),
            isNarrow: !!setup,
          },
        },
        createElement(PvConfigurator, {
          plan: own,
          onPlan: () => {},
          step: name,
          onStep: () => {},
        })
      )
    );

  it("asks for the country and says who is too far away", () => {
    const html = step("building", shown);
    expect(html).toContain("Willkommen bei uns.");
    expect(html).toContain("Deutschland");
    expect(html).toContain(
      messages.LandingPage.PvConfigurator.building.outside
    );
    expect(html).toContain('maxLength="5"');
  });

  it("offers its modules, and no photo outside of Austria", () => {
    const html = step("roof", shown);
    expect(html).toContain("Modul Zwei");
    const { roof } = messages.LandingPage.PvConfigurator;
    expect(html).toContain(roof.noMap);
    expect(html).not.toContain(roof.moduleWp);
    const home = { ...plan, own: { ...plan.own!, country: "AT" as const } };
    expect(step("roof", shown, home)).not.toContain(roof.noMap);
  });

  it("shows its storages, extras and where the numbers are from", () => {
    const html = step("result", shown);
    expect(html).toContain("Ladestation");
    expect(html).toMatch(/>10\skWh</);
    expect(html).toContain("Netz Muster");
    expect(html).toContain("01.01.2027");
  });

  it("changes nothing on our own page", () => {
    const { own: _, ...ours } = plan;
    const html = (["building", "roof", "result"] as const)
      .map((name) => step(name, null, { ...ours, postalCode: "8010" }))
      .join("");
    expect(html).toContain(messages.LandingPage.PvConfigurator.building.intro);
    for (const text of ["Deutschland", "Modul Zwei", "Ladestation"]) {
      expect(html).not.toContain(text);
    }
  });

  it("stands folded up in the questionnaire", () => {
    const field = (value: unknown) =>
      renderToStaticMarkup(
        createElement(PvField, {
          configurator: "haus",
          value,
          onChange: () => {},
          words: formWords("de", {}),
          language: "de",
          server: {
            configurators: { haus: shown },
            texts: { de: ALL_TEXTS },
            askPrices: () => Promise.reject(new Error("not here")),
          },
        })
      );
    const { embedded } = messages.LandingPage.PvConfigurator;
    expect(field(null)).toContain(embedded.open);
    expect(field(plan)).toContain(embedded.change);
    expect(field(plan)).toContain("Modul Eins");
  });
});
