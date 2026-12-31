import { STANDARD_TEMPLATE } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import { parseTemplate } from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { describe, expect, it } from "vitest";
import {
  contentOfDraft,
  draftOf,
  emptyStep,
  emptyTask,
  isSameContent,
  movedEntry,
} from "../templateDraft";
import { fitInto, jpegName } from "../photoUpload";

describe("a Vorlage while it is changed", () => {
  it("is unchanged when it is opened", () => {
    expect(
      isSameContent(draftOf(STANDARD_TEMPLATE), draftOf(STANDARD_TEMPLATE))
    ).toBe(true);
  });

  it("can be saved as it is", () => {
    const parsed = parseTemplate(contentOfDraft(draftOf(STANDARD_TEMPLATE)));
    expect("value" in parsed && parsed.value.steps.length).toBe(
      STANDARD_TEMPLATE.steps.length
    );
  });

  it("leaves out empty tasks and page ids", () => {
    const draft = draftOf({ name: " Test ", description: "", steps: [] });
    draft.steps.push({
      ...emptyStep(),
      title: " Gerüst ",
      tasks: [emptyTask(), { ...emptyTask(), title: " Bestellen " }],
    });
    const content = contentOfDraft(draft);
    expect(content.name).toBe("Test");
    expect(content.steps[0]).toEqual({
      key: "",
      title: "Gerüst",
      when: null,
      tasks: [{ title: "Bestellen", when: null, needsPhoto: false }],
      phase: null,
      meaning: "",
      customer: "",
      informCustomer: false,
    });
  });

  it("moves entries and stops at the ends", () => {
    const list = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const ids = (entries: { id: number }[]) => entries.map(({ id }) => id);
    expect(ids(movedEntry(list, 2, "up"))).toEqual([2, 1, 3]);
    expect(ids(movedEntry(list, 2, "down"))).toEqual([1, 3, 2]);
    expect(ids(movedEntry(list, 1, "up"))).toEqual([1, 2, 3]);
    expect(ids(movedEntry(list, 9, "down"))).toEqual([1, 2, 3]);
  });
});

describe("photos before the upload", () => {
  it("get smaller, never larger", () => {
    expect(fitInto(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitInto(800, 600, 2000)).toEqual({ width: 800, height: 600 });
    expect(fitInto(9000, 3, 2000)).toEqual({ width: 2000, height: 1 });
  });

  it("are named as JPEG", () => {
    expect(jpegName("Dach.West.HEIC")).toBe("Dach.West.jpg");
    expect(jpegName("")).toBe("Foto.jpg");
  });
});
