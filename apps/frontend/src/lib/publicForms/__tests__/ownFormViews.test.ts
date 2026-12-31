import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
import { QuestionsPart } from "@com.synergy/frontend-ui/forms/QuestionsPart";
import { FormRunner } from "@com.synergy/frontend-ui/ownForms/FormRunner";
import { PagePreview } from "@com.synergy/frontend-ui/ownForms/PagePreview";

const COMPANY = {
  name: "Dach Muster GmbH",
  logo: "",
  color: "#335577",
  privacyUrl: "https://www.example.com/datenschutz",
};
const TODAY = "2027-03-01";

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
});

describe("the list in the editor", () => {
  it("opens the settings of every kind", () => {
    const definition = everything();
    const page = definition.pages.at(-1)!;
    for (const question of page.questions) {
      const html = renderToStaticMarkup(
        createElement(QuestionsPart, {
          definition: definition,
          place: { page: page.key, question: question.key, isOpen: true },
          problems: publishProblems(definition, {
            privacyUrl: "",
            hasMontage: true,
            hasPv: true,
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
