import { describe, expect, it } from "vitest";
import { sortAnswers } from "../answers";
import { readDefinition } from "../definition";
import {
  answerRows,
  buildSubmitData,
  editedData,
  type StoredAnswers,
} from "../submitData";
import { formWords } from "../texts";

const definition = readDefinition({
  pages: [
    {
      key: "start",
      questions: [
        {
          key: "roof",
          kind: "choice",
          title: "Dach",
          options: [
            { key: "flat", label: "Flach" },
            { key: "steep", label: "Schräg" },
          ],
        },
        {
          key: "note",
          kind: "text",
          title: "Neigung",
          showIf: { question: "roof", op: "is", value: "steep" },
        },
      ],
    },
  ],
});
const sorted = (answers: Record<string, unknown>) =>
  sortAnswers(definition, answers, {
    words: formWords("de"),
    today: "2027-01-10",
    maxFileMb: 10,
    language: "de" as const,
  });

describe("editedData", () => {
  it("replaces the answers and keeps what else is stored", () => {
    const stored = {
      ...buildSubmitData(definition, sorted({ roof: "flat" })),
      other: { uid: "other", title: "", description: "", form: {} },
    };
    const data = editedData(
      definition,
      stored,
      sorted({ roof: "steep", note: "30 Grad" })
    );
    expect(data.other).toEqual(stored.other);
    const { other: _, ...own } = data;
    expect(answerRows(own as StoredAnswers)).toEqual([
      ["Dach", "Schräg"],
      ["Neigung", "30 Grad"],
    ]);
  });

  it("starts from nothing, too", () => {
    expect(editedData(definition, undefined, sorted({ roof: "flat" }))).toEqual(
      buildSubmitData(definition, sorted({ roof: "flat" }))
    );
  });
});
