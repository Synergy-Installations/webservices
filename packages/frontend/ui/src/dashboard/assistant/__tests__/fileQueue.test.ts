import { describe, expect, it, vi } from "vitest";
import { createFileQueue, UploadError } from "../fileQueue";
import { resultLink } from "../resultLink";

const SUBMIT = "a".repeat(24);
const file = (name: string) => new File(["x"], name);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Uploads end when the test says so. */
function slowQueue() {
  const running: {
    name: string;
    submitId: string;
    done: (id: string) => void;
    fail: (error: Error) => void;
  }[] = [];
  const onArrived = vi.fn();
  const queue = createFileQueue({
    upload: (submitId, { name }) =>
      new Promise((done, fail) => running.push({ name, submitId, done, fail })),
    onArrived,
  });
  const states = () =>
    queue.getSnapshot().map(({ name, state }) => `${name} ${state}`);
  return { queue, running, onArrived, states };
}

describe("files on their way to the assistant", () => {
  it("are uploaded three at a time and leave the list", async () => {
    const { queue, running, onArrived, states } = slowQueue();
    queue.add(SUBMIT, ["1", "2", "3", "4"].map(file));
    expect(running.map(({ name }) => name)).toEqual(["1", "2", "3"]);
    running[1].done("id-2");
    await settle();
    expect(running).toHaveLength(4);
    expect(onArrived).toHaveBeenCalledTimes(1);
    expect(states()).toEqual(["1 uploading", "3 uploading", "4 uploading"]);
    expect(queue.arrivedIn(SUBMIT)).toEqual(["id-2"]);
    expect(queue.arrivedIn("b".repeat(24))).toEqual([]);
  });

  it("stay if it did not work, and can be sent again", async () => {
    const { queue, running, states } = slowQueue();
    queue.add(SUBMIT, [file("plan.pdf")]);
    running[0].fail(new UploadError("Hier gehen nur Fotos."));
    await settle();
    const [failed] = queue.getSnapshot();
    expect(failed).toMatchObject({
      state: "failed",
      reason: "Hier gehen nur Fotos.",
    });
    queue.again(failed.key);
    expect(states()).toEqual(["plan.pdf uploading"]);
    // On its way it cannot be taken out.
    queue.drop(failed.key);
    expect(states()).toHaveLength(1);
    running[1].fail(new Error("network"));
    await settle();
    expect(queue.getSnapshot()[0].reason).toBe("Das hat nicht geklappt.");
    queue.drop(failed.key);
    expect(states()).toEqual([]);
  });

  it("wait outside of an Anfrage until one is chosen", () => {
    const { queue, running, states } = slowQueue();
    queue.add(null, [file("a.jpg"), file("b.jpg")]);
    expect(running).toEqual([]);
    expect(states()).toEqual(["a.jpg waiting", "b.jpg waiting"]);
    queue.assign(SUBMIT);
    expect(running.map(({ submitId }) => submitId)).toEqual([SUBMIT, SUBMIT]);
  });

  it("can go elsewhere while they wait, and only then", () => {
    const { queue } = slowQueue();
    queue.add(SUBMIT, [file("plan.pdf")]);
    queue.add(null, [file("Kunden.xlsx")]);
    const waiting = queue.waiting();
    expect(waiting.map(({ file: { name } }) => name)).toEqual(["Kunden.xlsx"]);
    // Nothing is lost until it has arrived there.
    expect(queue.getSnapshot()).toHaveLength(2);
    waiting.forEach(({ key }) => queue.drop(key));
    expect(queue.getSnapshot().map(({ name }) => name)).toEqual(["plan.pdf"]);
  });

  it("are told to Claude once, and again in a new conversation", async () => {
    const { queue, running } = slowQueue();
    queue.add(SUBMIT, [file("a.jpg")]);
    running[0].done("id-a");
    await settle();
    queue.told(["id-a", "id-old"]);
    expect(queue.arrivedIn(SUBMIT)).toEqual([]);
    expect(queue.isTold("id-old")).toBe(true);
    queue.forget();
    expect(queue.isTold("id-a")).toBe(false);
  });
});

describe("the link after a card", () => {
  const post = (path: string, data?: unknown) =>
    resultLink(
      { method: "POST", path: `/api/dashboard/submits/${path}` },
      data
    );

  it("leads to what is new", () => {
    expect(post("manual", { _id: SUBMIT })).toMatchObject({
      href: `/dashboard/submits/${SUBMIT}`,
      newSubmitId: SUBMIT,
    });
    expect(post(`${SUBMIT}/offers/draft`)?.href).toMatch(/angebot$/);
    expect(post(`${SUBMIT}/papers`)?.href).toMatch(/unterlagen$/);
    expect(post(`${SUBMIT}/papers/${SUBMIT}/draft`)?.href).toMatch(
      /unterlagen$/
    );
  });

  it("is not needed for the rest, and never leads elsewhere", () => {
    expect(post(`${SUBMIT}/work-times`)).toBeNull();
    expect(post("manual", { _id: "../../evil" })).toBeNull();
    expect(post("manual")).toBeNull();
    expect(
      resultLink(
        { method: "PUT", path: `/api/dashboard/submits/${SUBMIT}/papers` },
        null
      )
    ).toBeNull();
  });
});
