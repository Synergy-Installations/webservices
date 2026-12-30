import { describe, expect, it } from "vitest";
import { tasksToStepDescription } from "../../templates/templateMatching";
import {
  countTasks,
  INTERNAL_STEP_FIELDS,
  newTasks,
  openTasksSentence,
  parseTaskInput,
  sortTasks,
  stepForViewer,
  StepTask,
  swapTasks,
  taskCountLabel,
  tasksFromDescription,
  tickUpdate,
} from "../stepTasks";

let id = 0;
const make = (titles: string[]) =>
  newTasks(
    titles.map((title) => ({ title })),
    () => `t${++id}`
  );

describe("tasks of a step", () => {
  it("count what is done, open and still without a photo", () => {
    const tasks = make(["a", "b", "c"]);
    tasks[0].done = true;
    tasks[0].needsPhoto = true;
    tasks[1].needsPhoto = true;
    tasks[1].photos = [{ name: "dach.jpg", filePath: "/dach.jpg" }];
    const count = countTasks(tasks);
    expect(count).toEqual({ done: 1, total: 3, open: 2, withoutPhoto: 1 });
    expect(taskCountLabel(count)).toBe("1 von 3 erledigt");
    expect(taskCountLabel(countTasks(undefined))).toBe("");
    expect(openTasksSentence(2)).toBe("2 Aufgaben sind noch offen.");
    expect(openTasksSentence(1)).toBe("1 Aufgabe ist noch offen.");
    expect(openTasksSentence(0)).toBe("");
  });

  it("need a title", () => {
    expect(parseTaskInput({ title: "  " })).toHaveProperty("error");
    expect(parseTaskInput({ title: "x".repeat(301) })).toHaveProperty("error");
    expect(parseTaskInput({ title: " Dach messen ", needsPhoto: 1 })).toEqual({
      title: "Dach messen",
      needsPhoto: false,
    });
  });

  it("two ticks at once do not undo each other", () => {
    // Each update names the fields of its own task only, never the list.
    const update = tickUpdate(true, "anna", new Date(0));
    expect(Object.keys(update).every((key) => key.startsWith("tasks.$."))).toBe(
      true
    );
    expect(tickUpdate(false, "anna", new Date(0))).toEqual({
      "tasks.$.done": false,
      "tasks.$.doneAt": null,
      "tasks.$.doneBy": null,
    });
  });

  it("move by one place", () => {
    const tasks = make(["a", "b", "c"]);
    const apply = (list: StepTask[], swap: ReturnType<typeof swapTasks>) =>
      sortTasks(
        list.map((task) => ({
          ...task,
          order: swap?.find((s) => s.id === task.id)?.order ?? task.order,
        }))
      ).map((task) => task.title);
    expect(apply(tasks, swapTasks(tasks, tasks[2].id, "up"))).toEqual([
      "a",
      "c",
      "b",
    ]);
    expect(apply(tasks, swapTasks(tasks, tasks[0].id, "down"))).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(swapTasks(tasks, tasks[0].id, "up")).toBeNull();
    expect(swapTasks(tasks, "gone", "up")).toBeNull();
    const same = tasks.map((task) => ({ ...task, order: 1 }));
    expect(apply(same, swapTasks(same, same[1].id, "up"))[0]).toBe("b");
  });
});

describe("tasksFromDescription", () => {
  const paragraph = (text?: string) => ({
    type: "paragraph",
    ...(text ? { content: [{ type: "text", text }] } : {}),
  });

  it("takes the list a Vorlage wrote, and nothing is left", () => {
    expect(tasksFromDescription(tasksToStepDescription(["a", "b"]))).toEqual({
      titles: ["a", "b"],
      rest: null,
    });
  });

  it("leaves all other text where it is", () => {
    const list = tasksToStepDescription(["a"]).content[0];
    const { titles, rest } = tasksFromDescription({
      type: "doc",
      content: [paragraph("Achtung, Hund."), list, paragraph()],
    });
    expect(titles).toEqual(["a"]);
    expect(rest?.content).toEqual([paragraph("Achtung, Hund."), paragraph()]);
  });

  it("does not touch lists with more than plain lines", () => {
    const nested = {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            paragraph("a"),
            { type: "bulletList", content: [paragraph("b")] },
          ],
        },
      ],
    };
    const numbered = { type: "orderedList", content: [] };
    expect(
      tasksFromDescription({ type: "doc", content: [nested, numbered] })
    ).toEqual({
      titles: [],
      rest: { type: "doc", content: [nested, numbered] },
    });
    expect(tasksFromDescription("Text")).toEqual({ titles: [], rest: null });
  });
});

describe("stepForViewer", () => {
  const step = {
    _id: "1",
    title: "Montage",
    members: [],
    tasks: make(["a"]),
    dueDate: "2027-01-04",
    assigneeId: "2",
    assigneeName: "Anna Berger",
    templateKey: "montage",
  };

  it("gives customers no tasks, date or responsible person", () => {
    const seen = stepForViewer(step, false);
    for (const field of INTERNAL_STEP_FIELDS) {
      expect(seen).not.toHaveProperty(field);
    }
    expect(JSON.stringify(seen)).not.toMatch(/Anna|2027/);
    expect(seen).toMatchObject({ _id: "1", title: "Montage" });
  });

  it("gives them to who may see them", () => {
    expect(stepForViewer(step, true)).toMatchObject({
      tasks: step.tasks,
      dueDate: "2027-01-04",
    });
  });
});
