import { describe, expect, it } from "vitest";
import { TOUR_TOOL } from "../../tour/chapterCard";
import type { HistoryMessage } from "../history";
import { transcriptOf } from "../transcript";

const call = (
  input: unknown,
  { name = TOUR_TOOL, isError = false } = {}
): HistoryMessage[] => [
  { role: "user", content: [{ type: "text", text: "Zeig mir Abläufe." }] },
  {
    role: "assistant",
    content: [{ type: "tool_use", id: "t1", name, input }],
  },
  {
    role: "user",
    content: [
      {
        type: "tool_result",
        tool_use_id: "t1",
        is_error: isError,
        content: [{ type: "text", text: "Der Knopf steht in der Antwort." }],
      },
    ],
  },
  { role: "assistant", content: [{ type: "text", text: "So geht es." }] },
];

describe("a stored conversation", () => {
  it("still has the button to a chapter, in front of what came after it", () => {
    expect(transcriptOf(call({ kapitel: "processes" }))[1].parts).toEqual([
      {
        type: "card",
        card: { kind: "tourChapter", data: { chapter: "processes" } },
      },
      { type: "text", text: "So geht es." },
    ]);
  });

  it("has none for the list, a wrong chapter, a failure or another tool", () => {
    const text = [{ type: "text", text: "So geht es." }];
    for (const history of [
      call({}),
      call(null),
      call({ kapitel: "gibt-es-nicht" }),
      call({ kapitel: "processes" }, { isError: true }),
      call({ kapitel: "processes" }, { name: "termine_lesen" }),
    ]) {
      expect(transcriptOf(history)[1].parts).toEqual(text);
    }
  });
});
