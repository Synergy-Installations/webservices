import { describe, expect, it } from "vitest";
import {
  answerFiles,
  answerSections,
  keyFacts,
  mergeEditedAnswers,
  periodLabel,
  withFileAddresses,
  withoutFileAddresses,
} from "../answers/readAnswers";

const form = (type: string, selected: any, more: any = {}) => ({
  uid: `uid-${type}`,
  type,
  order: 1,
  defaultVisible: true,
  title: `Frage ${type}`,
  selected: { questionTitle: "", ...selected },
  ...more,
});
const question = (title: string, forms: Record<string, any>) => ({
  title,
  form: forms,
});
const valueOf = (entry: any) =>
  answerSections({ q: question("Titel", { f: entry }) })[0]?.rows[0]?.value;

describe("answerSections", () => {
  it("reads every kind of answer", () => {
    expect(valueOf(form("text", { inputValue: " Anna " }))).toBe("Anna");
    expect(
      valueOf(form("card-popup", { selectedOptions: ["Paneele", "Speicher"] }))
    ).toBe("Paneele, Speicher");
    expect(
      valueOf(
        form(
          "range",
          { selectedValue: "10" },
          {
            options: {
              range: { defaultValue: 1 },
              unit: { value: "kWp", spaceBetween: true, position: "after" },
            },
          }
        )
      )
    ).toBe("10 kWp");
    expect(
      valueOf(
        form("montage-datepicker", {
          montageStartDate: "2026-12-03",
          montageEndDate: "2026-12-05",
        })
      )
    ).toBe("03.12.2026 – 05.12.2026");
  });

  it("leaves out empty answers and the questions without any", () => {
    const sections = answerSections({
      leer: question("Leer", {
        a: form("text", { inputValue: "" }),
        b: form("select", { selectedOptions: ["Bitte auswählen"] }),
        c: form("file-upload", { selectedFiles: [] }),
        d: form("montage-datepicker", {}),
        // The slider was never moved.
        e: form(
          "range",
          { selectedValue: "1" },
          { options: { range: { defaultValue: 1 } } }
        ),
        f: form("text", { inputValue: "alt" }, { defaultVisible: false }),
        g: form("submit-button", {}),
      }),
      __legalConsent: { consents: {} },
      kaputt: null,
    });
    expect(sections).toEqual([]);
    expect(answerSections(undefined)).toEqual([]);
  });

  it("keeps files apart and only knows those in our own folders", () => {
    const data = {
      q: question("Dateien", {
        f: form("file-upload", {
          selectedFiles: [
            {
              name: "plan.pdf",
              downloadUrl:
                "https://files.example/user-upload/funnel/a/plan.pdf",
              localUrl: "blob:old",
            },
            { name: "x.pdf", downloadUrl: "javascript:alert(1)" },
          ],
        }),
      }),
    };
    expect(answerSections(data)).toEqual([]);
    expect(answerFiles(data)).toEqual([
      { name: "plan.pdf", filePath: "/user-upload/funnel/a/plan.pdf" },
      { name: "x.pdf", filePath: null },
    ]);
    expect(answerFiles(undefined)).toEqual([]);

    // The form shows them through the dashboard and stores no address.
    const filesIn = (answers: any) => answers.q.form.f.selected.selectedFiles;
    const shown = withFileAddresses(data, "0123456789abcdef01234567");
    expect(filesIn(shown)[0].localUrl).toMatch(
      /^\/api\/dashboard\/submits\/0123456789abcdef01234567\/files\?kind=answers/
    );
    expect(filesIn(shown)[1].localUrl).toBeUndefined();
    expect(filesIn(withoutFileAddresses(shown))[0]).toEqual({
      name: "plan.pdf",
      downloadUrl: "https://files.example/user-upload/funnel/a/plan.pdf",
    });
  });

  it("survives kinds of questions it does not know", () => {
    expect(valueOf(form("pv-configurator", { pvPlan: { roofs: [1] } }))).toBe(
      "Ausgefüllt"
    );
    expect(valueOf(form("pv-configurator", { pvPlan: null }))).toBeUndefined();
    expect(valueOf(form("neu", { inputValue: "lesbar" }))).toBe("lesbar");
    expect(valueOf(form("neu", undefined))).toBeUndefined();
  });

  it("does not repeat the title and keeps the order", () => {
    const [section] = answerSections({
      q: question("Untergrund", {
        b: form("text", { inputValue: "zwei" }, { order: 2 }),
        a: form("text", { inputValue: "eins" }, { title: "Untergrund" }),
      }),
    });
    expect(section.rows.map((row) => [row.label, row.value])).toEqual([
      ["", "eins"],
      ["Frage text", "zwei"],
    ]);
  });
});

describe("configurator forms", () => {
  it("are left out of the answers (they have their own card)", () => {
    const sections = answerSections({
      q: question("Planung", {
        p: form(
          "pv-configurator",
          { pvPlan: { version: 1 } },
          { uid: "project-pv-plan-configurator" }
        ),
        t: form("text", { inputValue: "Anna" }),
      }),
    });
    expect(sections[0].rows.map((row) => row.value)).toEqual(["Anna"]);
  });
});

describe("keyFacts", () => {
  it("shows the few answers that matter", () => {
    const facts = keyFacts({
      createdAt: "2026-12-10T11:00:00.000Z",
      data: {
        q: question("Komponenten", {
          c: form("card-popup", { selectedOptions: ["Paneele"] }),
        }),
        l: question("Leistung", {
          r: form(
            "range",
            { selectedValue: "10" },
            {
              uid: "interested-products-range-2",
              options: { range: { defaultValue: 1 }, unit: { value: "kWp" } },
            }
          ),
        }),
      },
    });
    expect(facts).toEqual([
      { label: "Gewünscht", value: "Paneele" },
      { label: "Leistung", value: "10 kWp" },
      { label: "Eingegangen am", value: "10.12.2026" },
    ]);
  });

  it("names the way in, unless it is the questionnaire", () => {
    expect(keyFacts({ source: "pv-configurator", data: {} })).toEqual([
      { label: "Eingegangen über", value: "PV-Konfigurator" },
    ]);
    expect(keyFacts({ source: "funnel", data: {} })).toEqual([]);
  });

  it("is empty without anything known", () => {
    expect(keyFacts(undefined)).toEqual([]);
  });
});

describe("mergeEditedAnswers", () => {
  const plan = form("pv-configurator", { pvPlan: { roofs: [1] } });
  const name = form("text", { inputValue: "alt" });
  const edited = form("text", { inputValue: "neu" });

  it("keeps what the form could not show", () => {
    expect(
      mergeEditedAnswers(
        { q: { title: "T", form: { plan, name } } },
        { q: { title: "T", form: { name: edited } } }
      )
    ).toEqual({ q: { title: "T", form: { name: edited, plan } } });
  });

  it("keeps the edited answer and what was removed on purpose", () => {
    const changed = form("pv-configurator", { pvPlan: null });
    expect(
      mergeEditedAnswers(
        { q: { title: "T", form: { plan, name } } },
        { q: { title: "T", form: { plan: changed } } }
      )
    ).toEqual({ q: { title: "T", form: { plan: changed } } });
  });

  it("works without stored answers", () => {
    expect(mergeEditedAnswers(undefined, { a: 1 })).toEqual({ a: 1 });
  });
});

describe("periodLabel", () => {
  it("shows one day once", () => {
    expect(periodLabel("2026-12-03", "2026-12-03")).toBe("03.12.2026");
    expect(periodLabel("", "")).toBe("");
  });
});
