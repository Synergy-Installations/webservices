import { describe, expect, it } from "vitest";
import { type Block, blockDetail, blockWords, listWords } from "../blocks";

const wait = (days: number): Block => ({
  id: "warten",
  kind: "wait",
  until: { kind: "requests" },
  late: { days, blocks: [] },
});

describe("days in the sentences of an Ablauf", () => {
  it("read as one would say them", () => {
    expect(blockDetail(wait(8))).toBe(
      "Spätestens nach 8 Tagen geht es weiter."
    );
    expect(blockDetail(wait(1))).toBe("Spätestens nach 1 Tag geht es weiter.");
    expect(listWords(wait(8), "late")).toBe("Kommt 8 Tage lang nichts");
    const task: Block = {
      id: "aufgabe",
      kind: "action",
      action: {
        kind: "taskFor",
        title: "Anrufen",
        note: "",
        personId: "",
        days: 3,
      },
    };
    expect(blockWords(task)).toContain("fällig nach 3 Tagen");
  });
});

describe("placeholders in the sentences of an Ablauf", () => {
  const task = (title: string): Block => ({
    id: "aufgabe",
    kind: "action",
    action: { kind: "taskFor", title, note: "", personId: "", days: 0 },
  });
  const names = {
    input: (key: string) => (key === "nummer" ? "Nummer" : undefined),
  };

  it("say what will stand there", () => {
    expect(blockWords(task("Anrufen: {{projekt.name}}"))).toContain(
      "„Anrufen: [Projekt]“"
    );
    expect(
      blockWords(task("{{angabe.nummer}}: {{ergebnis}}"), names)
    ).toContain("„[Nummer]: [Ergebnis des Assistenten]“");
    expect(
      blockDetail({
        id: "fragen",
        kind: "approval",
        to: "office",
        personId: "",
        text: "Passt {{kunde.name}}?",
        days: 3,
        yes: [],
        no: [],
      } as unknown as Block)
    ).toBe("Passt [Name des Kunden]?");
  });

  it("leave alone what is none", () => {
    expect(blockWords(task("{{unbekannt}} {x}"))).toContain(
      "{{unbekannt}} {x}"
    );
  });
});
