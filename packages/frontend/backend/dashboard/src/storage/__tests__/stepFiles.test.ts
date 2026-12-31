import { describe, expect, it } from "vitest";
import type { StoredFile } from "../../auth/submitInput";
import {
  pickStepFileChanges,
  stepFileUpdates,
  type StepFileChanges,
} from "../stepFiles";

const SUBMIT = "0123456789abcdef01234567";
const file = (name: string): StoredFile => ({
  name,
  filePath: `/user-upload/dashboard/${SUBMIT}-${"1".repeat(24)}/${name}`,
});
const [A, B, C, D] = ["a.jpg", "b.jpg", "c.jpg", "d.jpg"].map(file);

/** What MongoDB does with these updates, one after the other. */
function apply(
  assets: StoredFile[],
  updates: ReturnType<typeof stepFileUpdates>
) {
  return updates.reduce((list, { filter, update }) => {
    const missing = (filter["assets.filePath"] as { $ne: string } | undefined)
      ?.$ne;
    if (missing && list.some((entry) => entry.filePath === missing))
      return list;
    const { $pull, $push } = update as any;
    return $pull
      ? list.filter(
          (entry) => !$pull.assets.filePath.$in.includes(entry.filePath)
        )
      : [...list, $push.assets];
  }, assets);
}
const updatesOf = (body: unknown) =>
  stepFileUpdates(pickStepFileChanges(body, SUBMIT) as StepFileChanges);

describe("two people change the files of a step", () => {
  it("everything both added stays, whoever saves first", () => {
    const first = updatesOf({ addAssets: [B] });
    const second = updatesOf({ addAssets: [C, D], removeAssets: [A.filePath] });
    const names = (list: StoredFile[]) =>
      list.map((entry) => entry.name).sort();
    // Every order in which the single updates can reach the database.
    for (let position = 0; position <= second.length; position++) {
      const mixed = [
        ...second.slice(0, position),
        ...first,
        ...second.slice(position),
      ];
      expect(names(apply([A], mixed))).toEqual(["b.jpg", "c.jpg", "d.jpg"]);
    }
  });

  it("a repeated request adds nothing twice", () => {
    const updates = updatesOf({ addAssets: [B] });
    expect(apply([A], [...updates, ...updates])).toEqual([A, B]);
  });

  it("an old page adds its files and takes nothing out", () => {
    // Opened before B was added; sends its whole list.
    expect(apply([A, B], updatesOf({ assets: [A, C] }))).toEqual([A, B, C]);
    expect(pickStepFileChanges({ assets: [] }, SUBMIT)).toBeNull();
  });
});

describe("pickStepFileChanges", () => {
  it("only adds files that were uploaded for this Anfrage", () => {
    const foreign = {
      name: "x",
      filePath: `/user-upload/dashboard/${"f".repeat(24)}/x.pdf`,
    };
    expect(pickStepFileChanges({ addAssets: [foreign] }, SUBMIT)).toBeNull();
    expect(pickStepFileChanges({ addAssets: [foreign, A] }, SUBMIT)).toEqual({
      add: [A],
      remove: [],
    });
  });

  it("ignores requests without files", () => {
    for (const body of [
      null,
      "x",
      { title: "Montage" },
      { removeAssets: [1, "", null] },
    ]) {
      expect(pickStepFileChanges(body, SUBMIT)).toBeNull();
    }
  });
});
