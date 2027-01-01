import { describe, expect, it } from "vitest";
import {
  extractSubmitFields,
  extractWorkFacts,
} from "../../scheduling/submitFields";
import { submitScopeOf } from "../../templates/templateMatching";
import { checkAnswers } from "../answers";
import { questionsOf, readDefinition } from "../definition";
import { mayPublish, publishProblems } from "../publishCheck";
import { STARTER_KEYS, starterDefinition } from "../starters";
import {
  answersOfData,
  buildSubmitData,
  plainAnswersOfData,
} from "../submitData";
import { formWords } from "../texts";

const context = {
  privacyUrl: "https://www.example.com/datenschutz",
  hasMontage: true,
  hasPv: true,
  configurators: {},
};

describe("the questionnaires to start with", () => {
  it.each(STARTER_KEYS)("%s can go online as it is", (key) => {
    const definition = starterDefinition(key);
    expect(publishProblems(definition, context)).toEqual([]);
    // Reading it again changes nothing: keys stay for ever.
    expect(readDefinition(definition)).toEqual(definition);
  });

  it("an empty one still says what is missing", () => {
    const problems = publishProblems(starterDefinition(null), {
      ...context,
      privacyUrl: "",
    });
    expect(mayPublish(problems)).toBe(false);
    expect(problems.map(({ text }) => text).join(" ")).toContain(
      "Datenschutzseite"
    );
  });
});

describe("the answers of the PV questionnaire in an Anfrage", () => {
  const definition = starterDefinition("pv");
  const checked = checkAnswers(
    definition,
    {
      arbeiten: ["paneele", "speicher"],
      "material-da": false,
      komponenten: ["paneele", "speicher"],
      leistung: 9.5,
      dachart: "trapez",
      neigung: 30,
      hoehe: 8,
      adresse: { street: "Hauptplatz 1", zip: "8010", city: "Graz" },
      "kontakt-daten": {
        name: "Eva Muster",
        email: "eva@example.com",
        phone: "+43 660 1234567",
      },
      datenschutz: true,
    },
    {
      words: formWords("de"),
      today: "2027-01-10",
      maxFileMb: 10,
      language: "de",
    }
  );
  if ("errors" in checked) throw new Error(JSON.stringify(checked.errors));
  const data = buildSubmitData(definition, checked.value);
  const submit = { data };

  it("tell the calendar what it needs", () => {
    expect(extractSubmitFields(submit)).toEqual({
      customerName: "Eva Muster",
      email: "eva@example.com",
      phone: "+43 660 1234567",
      address: "Hauptplatz 1, 8010 Graz",
      kWp: 9.5,
      components: ["Paneele", "Speicher"],
    });
    expect(extractWorkFacts(submit)).toMatchObject({
      roofTypes: ["trapez"],
      tilt: 30,
      height: 8,
      hasStorage: true,
    });
  });

  it("tell the Vorlagen what is asked for, whatever the options are called", () => {
    expect(submitScopeOf(submit)).toMatchObject({
      handover: "speicher",
      components: ["paneele", "speicher"],
    });
  });

  it("can be read by the key of the question and changed again", () => {
    expect(plainAnswersOfData(data)).toMatchObject({
      leistung: 9.5,
      arbeiten: ["paneele", "speicher"],
      "material-da": false,
      adresse: "Hauptplatz 1, 8010 Graz",
      "kontakt-daten": "eva@example.com",
      // Shown, but left empty.
      zeitraum: null,
    });
    expect(answersOfData(data)).toEqual(checked.value.answers);
  });

  it("leave out what was not shown", () => {
    expect(plainAnswersOfData(data)).not.toHaveProperty("anzahl");
    expect(plainAnswersOfData(data)).not.toHaveProperty("zusatz-text");
  });
});

it("every question of a starter has a key of its own", () => {
  for (const key of STARTER_KEYS) {
    const keys = questionsOf(starterDefinition(key)).map(
      (question) => question.key
    );
    expect(new Set(keys).size, key).toBe(keys.length);
  }
});
