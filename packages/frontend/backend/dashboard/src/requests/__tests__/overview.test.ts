import { expect, it } from "vitest";
import { byWaiting, waitingProject } from "../overview";
import { asked } from "./fixtures";

const TODAY = "2027-01-20";
const project = { submitId: "p", name: "Dach", mayManage: true };

it("counts what is there and how long the oldest waits", () => {
  const row = waitingProject(
    project,
    [
      asked({ _id: "a", askedOn: "2027-01-18" }),
      asked({ _id: "b", askedOn: "2027-01-12", dueDate: "2027-01-19" }),
      asked({ _id: "c", state: "answered" }),
      asked({ _id: "d", state: "accepted" }),
      asked({ _id: "e", state: "withdrawn" }),
    ],
    TODAY
  );
  expect(row).toMatchObject({
    count: { all: 4, there: 2 },
    days: 8,
    isLate: true,
    toCheck: 1,
    mayRemind: true,
  });
  expect(row?.missing.map(({ _id }) => _id)).toEqual(["b", "a"]);
});

it("is nothing once all is accepted", () => {
  expect(
    waitingProject(project, [asked({ state: "accepted" })], TODAY)
  ).toBeNull();
});

it("reminds once a day, not on the first, and only whoever may", () => {
  const may = (more: Parameters<typeof asked>[0], mayManage = true) =>
    waitingProject({ ...project, mayManage }, [asked(more)], TODAY)?.mayRemind;
  expect(may({})).toBe(true);
  expect(may({ remindedOn: TODAY })).toBe(false);
  expect(may({ askedOn: TODAY })).toBe(false);
  expect(may({}, false)).toBe(false);
});

it("puts what is late first, and what only has to be looked at last", () => {
  const row = (name: string, more: Parameters<typeof asked>[0]) =>
    waitingProject({ ...project, name }, [asked(more)], TODAY)!;
  const rows = [
    row("ansehen", { state: "answered" }),
    row("neu", { askedOn: "2027-01-19" }),
    row("alt", { askedOn: "2027-01-02" }),
    row("spät", { askedOn: "2027-01-19", dueDate: "2027-01-19" }),
  ];
  expect(rows.sort(byWaiting).map(({ name }) => name)).toEqual([
    "spät",
    "alt",
    "neu",
    "ansehen",
  ]);
});
