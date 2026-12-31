import { describe, expect, it } from "vitest";
import { readTaskView, STANDARD_VIEW } from "../taskView";

describe("the remembered view of „Aufgaben“", () => {
  it("survives nonsense in the browser", () => {
    for (const stored of [null, "", "{", "[]", '"x"', '{"layout":"x"}']) {
      expect(readTaskView(stored), String(stored)).toEqual(STANDARD_VIEW);
    }
    const view = { ...STANDARD_VIEW, layout: "board", who: "all" } as const;
    expect(readTaskView(JSON.stringify(view))).toEqual(view);
  });
});
