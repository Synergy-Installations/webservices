import { describe, expect, it } from "vitest";
import { actKey, editedAct } from "../acts";
import { type Block, newBlock, PROCESS_LIMITS } from "../blocks";
import {
  newProcess,
  parseProcessSetup,
  type Process,
  processChanges,
  processErrors,
  processesForOthers,
  readProcessSetup,
  restoredProcesses,
  withVersions,
} from "../process";
import { ACT_KINDS, FORBIDDEN, judge, PROCESS_RIGHT_KEYS } from "../rights";
import { processForService, SMALL_PROCESSES } from "../shipped";
import { lateAt, MAX_TRIES, retryAt, untilAt, viennaTime } from "../time";
import { allBlocks, enterList, insertBlock, nextAfter } from "../tree";

const task = (id: string): Block => ({
  id,
  kind: "action",
  action: {
    kind: "taskFor",
    title: `Aufgabe ${id}`,
    note: "",
    personId: "",
    days: 1,
  },
});
const process = (more: Partial<Process> = {}): Process => ({
  ...newProcess("ablauf"),
  name: "Ablauf",
  isOn: true,
  blocks: [task("a")],
  ...more,
});
const wait = (id: string, late: Block[] | null): Block => ({
  id,
  kind: "wait",
  until: { kind: "event", events: ["offerAccepted"] },
  late: late && { days: 3, blocks: late },
});

describe("the way through the blocks", () => {
  const approval: Block = {
    id: "frage",
    kind: "approval",
    text: "Passt das?",
    to: "office",
    personId: "",
    days: 3,
    no: [task("absage")],
  };
  const branch: Block = {
    id: "weg",
    kind: "branch",
    paths: [{ id: "w1", conditions: [], blocks: [task("im-weg")] }],
    otherwise: [],
  };
  const blocks = [
    task("a"),
    branch,
    wait("warten", [task("spaet")]),
    approval,
    task("z"),
  ];

  it("goes on behind the block around it", () => {
    expect(nextAfter(blocks, "a")).toBe("weg");
    expect(enterList(blocks, branch, "path:w1")).toBe("im-weg");
    expect(enterList(blocks, branch, "else")).toBe("warten");
    expect(nextAfter(blocks, "im-weg")).toBe("warten");
    expect(nextAfter(blocks, "spaet")).toBe("frage");
    expect(nextAfter(blocks, "z")).toBeNull();
  });

  it("never comes back to what needed the „Ja“", () => {
    expect(enterList(blocks, approval, "no")).toBe("absage");
    expect(nextAfter(blocks, "absage")).toBeNull();
    expect(enterList(blocks, { ...approval, no: [] }, "no")).toBeNull();
  });

  it("has no way back, so no run can go round in a circle", () => {
    for (const { block } of allBlocks(blocks)) {
      const seen = new Set<string>();
      for (let id: string | null = block.id; id; id = nextAfter(blocks, id)) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }
  });
});

describe("a process as it is stored", () => {
  it("is refused switched on while something is missing, not switched off", () => {
    const unfinished = process({ blocks: [newBlock("assistant", "b1")] });
    const on = parseProcessSetup({ processes: [unfinished] });
    expect("errors" in on && on.errors["ablauf.b1"]).toContain("Assistent");
    const off = parseProcessSetup({
      processes: [{ ...unfinished, isOn: false }],
    });
    expect("value" in off).toBe(true);
    // Whatever stands in the database does not run half.
    expect(
      readProcessSetup({ processes: [unfinished] }).processes[0].isOn
    ).toBe(false);
  });

  it("has an end to its size and depth", () => {
    const many = Array.from({ length: PROCESS_LIMITS.blocks + 1 }, (_, n) =>
      task(`b${n}`)
    );
    const parsed = parseProcessSetup({
      processes: [process({ blocks: many })],
    });
    expect("errors" in parsed && parsed.errors["ablauf.blocks"]).toContain(
      String(PROCESS_LIMITS.blocks)
    );
    let deep: Block = task("innen");
    for (let n = 0; n <= PROCESS_LIMITS.depth; n++) {
      deep = wait(`w${n}`, [deep]);
    }
    const nested = parseProcessSetup({
      processes: [process({ blocks: [deep] })],
    });
    expect("errors" in nested).toBe(true);
  });

  it("does not let processes start each other in a circle", () => {
    const starts = (id: string, other: string) =>
      process({
        id,
        blocks: [
          {
            id: "start",
            kind: "action",
            action: { kind: "startProcess", processId: other },
          },
        ],
      });
    const circle = parseProcessSetup({
      processes: [starts("a", "b"), starts("b", "c"), starts("c", "a")],
    });
    expect("errors" in circle).toBe(true);
    const line = parseProcessSetup({
      processes: [starts("a", "b"), process({ id: "b" })],
    });
    expect("value" in line).toBe(true);
    const itself = parseProcessSetup({ processes: [starts("a", "a")] });
    expect("errors" in itself && itself.errors["a.start"]).toContain("selbst");
  });

  it("does not write to customers before somebody has confirmed it", () => {
    const mail = (confirmed: boolean) =>
      process({
        blocks: [
          {
            id: "mail",
            kind: "action",
            action: {
              kind: "mail",
              to: "customer",
              personId: "",
              subject: "Hallo",
              body: "Guten Tag",
              confirmed,
            },
          },
        ],
      });
    expect(processErrors(mail(false)).mail).toBeTruthy();
    expect(processErrors(mail(true))).toEqual({});
  });

  it("keeps what comes from outside away from texts for customers", () => {
    const with_ = (to: "customer" | "office") =>
      processErrors(
        process({
          trigger: { kind: "webhook", each: "project" },
          inputs: [{ key: "quelle", name: "Quelle", from: "quelle" }],
          blocks: [
            {
              id: "mail",
              kind: "action",
              action: {
                kind: "mail",
                to,
                personId: "",
                subject: "Hallo",
                body: "{{angabe.quelle}}",
                confirmed: true,
              },
            },
          ],
        })
      ).mail;
    expect(with_("customer")).toContain("{{angabe.quelle}}");
    expect(with_("office")).toBeUndefined();
  });

  it("counts its versions, only when it does something else", () => {
    const before = { isPaused: false, processes: [process({ version: 4 })] };
    const after = (change: Partial<Process>) =>
      withVersions(before, {
        isPaused: false,
        processes: [process({ version: 99, ...change })],
      }).processes[0].version;
    expect(after({ name: "Anders" })).toBe(4);
    expect(after({ blocks: [task("a"), task("b")] })).toBe(5);
  });

  it("an old version comes back switched off, if it is another one", () => {
    const here = { isPaused: true, processes: [process()] };
    const same = restoredProcesses(here, {
      isPaused: false,
      processes: [process()],
    });
    expect(same).toMatchObject({ isPaused: true, processes: [{ isOn: true }] });
    const other = restoredProcesses(here, {
      isPaused: false,
      processes: [process({ blocks: [task("x")] })],
    });
    expect(other.processes[0].isOn).toBe(false);
  });

  it("goes to others without people, addresses, rights and switched off", () => {
    const person = "0000000000000000000000ff";
    const shared = processesForOthers({
      isPaused: true,
      processes: [
        process({
          conditions: [{ kind: "person", is: true, personId: person }],
          blocks: [
            {
              id: "hook",
              kind: "action",
              action: {
                kind: "webhook",
                url: "https://example.com/geheim-123",
                fields: ["step"],
              },
            },
            {
              id: "frage",
              kind: "approval",
              text: "Passt das?",
              to: "person",
              personId: person,
              days: 3,
              no: [
                {
                  id: "sagen",
                  kind: "action",
                  action: {
                    kind: "notify",
                    to: "person",
                    personId: person,
                    text: "Nein",
                  },
                },
              ],
            },
            {
              id: "claude",
              kind: "assistant",
              instruction: "Sieh nach.",
              allowed: ["tasks", "requests"],
              messages: [],
              result: "text",
              options: [],
              days: 3,
              confirmed: true,
            },
          ],
        }),
      ],
    });
    const text = JSON.stringify(shared);
    expect(text).not.toContain(person);
    expect(text).not.toContain("geheim-123");
    expect(shared).toMatchObject({
      isPaused: false,
      processes: [{ isOn: false, isDraft: true, version: 1 }],
    });
    expect(shared.processes[0].blocks[2]).toMatchObject({
      allowed: [],
      confirmed: false,
    });
  });

  it("writes into the Änderungsprotokoll what was changed", () => {
    const before = { isPaused: false, processes: [process()] };
    const after = {
      isPaused: true,
      processes: [
        process({
          isOn: false,
          blocks: insertBlock([task("a")], "", 1, task("b")),
        }),
      ],
    };
    expect(processChanges(before, after).map(({ key }) => key)).toEqual([
      "Alle Abläufe angehalten",
      "Ablauf „Ablauf“",
      "Ablauf „Ablauf“: eingeschaltet",
    ]);
  });
});

describe("the shipped ones", () => {
  it("can be stored as they are and need only a confirmation to run", () => {
    const shipped = [
      processForService({ key: "waermepumpe", name: "Wärmepumpe" }),
      processForService({ key: "wallbox", name: "Wallbox" }),
      ...SMALL_PROCESSES,
    ];
    const parsed = parseProcessSetup({ processes: shipped });
    expect("value" in parsed && parsed.value.processes).toEqual(shipped);
    for (const one of shipped) {
      expect(one).toMatchObject({ isOn: false, isDraft: true });
      const messages = new Set(Object.values(processErrors(one)));
      expect(Array.from(messages)).toEqual([
        "Bitte bestätigen, dass die E-Mail ohne Rückfrage an Kunden geht.",
      ]);
    }
  });
});

describe("days", () => {
  it("begin in the morning of Austria, also when the clocks change", () => {
    // 28 March 2027: from 2 to 3 o'clock.
    expect(viennaTime("2027-03-27", 8).toISOString()).toBe(
      "2027-03-27T07:00:00.000Z"
    );
    expect(viennaTime("2027-03-28", 8).toISOString()).toBe(
      "2027-03-28T06:00:00.000Z"
    );
    // 31 October 2027: back again.
    expect(viennaTime("2027-10-30", 8).toISOString()).toBe(
      "2027-10-30T06:00:00.000Z"
    );
    expect(viennaTime("2027-10-31", 8).toISOString()).toBe(
      "2027-10-31T07:00:00.000Z"
    );
    expect(viennaTime("2027-03-28", 0).toISOString()).toBe(
      "2027-03-27T23:00:00.000Z"
    );
  });

  it("are counted by the calendar, not by 24 hours", () => {
    const evening = new Date("2027-03-27T22:30:00Z"); // 23:30 in Vienna
    expect(lateAt({ days: 1 }, evening, 8)?.toISOString()).toBe(
      "2027-03-28T06:00:00.000Z"
    );
    expect(
      untilAt(
        { kind: "duration", amount: 3, unit: "days" },
        new Date("2027-10-29T10:00:00Z"),
        8,
        null
      )?.toISOString()
    ).toBe("2027-11-01T07:00:00.000Z");
    expect(
      untilAt(
        { kind: "date", of: "booking", fieldId: "", day: "", offset: -2 },
        evening,
        8,
        "2027-04-01"
      )?.toISOString()
    ).toBe("2027-03-30T06:00:00.000Z");
  });

  it("a failed block is tried again twice, then somebody has to look", () => {
    const now = new Date("2027-03-01T09:00:00Z");
    expect(retryAt(1, now)?.toISOString()).toBe("2027-03-01T09:15:00.000Z");
    expect(retryAt(2, now)?.toISOString()).toBe("2027-03-01T12:00:00.000Z");
    expect(retryAt(MAX_TRIES, now)).toBeNull();
  });
});

describe("what the assistant may do", () => {
  it("is only what is ticked; everything else waits for the office", () => {
    for (const [kind, right] of Object.entries(ACT_KINDS)) {
      expect(judge(kind, [])).toBe("card");
      expect(judge(kind, PROCESS_RIGHT_KEYS)).toBe(right ? "do" : "card");
      if (right) {
        const others = PROCESS_RIGHT_KEYS.filter((key) => key !== right);
        expect(judge(kind, others)).toBe("card");
      }
      // Neither over what somebody has written nor to more people.
      expect(judge(kind, PROCESS_RIGHT_KEYS, "overwrites")).toBe("card");
      expect(judge(kind, PROCESS_RIGHT_KEYS, "showsMore")).toBe("card");
    }
  });

  it("is never one of these, whatever is ticked", () => {
    const names = [
      ...Object.keys(FORBIDDEN),
      "releaseOffer",
      "deleteProject",
      "addPerson",
      "setPrice",
      "payInvoice",
      "constructor",
      "toString",
      "__proto__",
    ];
    for (const name of names) {
      expect(judge(name, [...PROCESS_RIGHT_KEYS, name])).toBe("never");
    }
  });

  it("a card can be worded differently, but not sent to somebody else", () => {
    const act = {
      kind: "ask",
      to: "crew",
      what: "photo",
      title: "Foto",
      hint: "",
      days: 3,
    } as const;
    expect(
      editedAct(act, { title: "Anderes Foto", to: "customer", kind: "write" })
    ).toEqual({ act: { ...act, title: "Anderes Foto" } });
    expect(editedAct(act, { title: " " })).toHaveProperty("error");
    expect(actKey({ ...act, title: " FOTO  " })).toBe(actKey(act));
  });
});
