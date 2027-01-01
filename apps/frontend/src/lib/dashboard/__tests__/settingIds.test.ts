/**
 * The Änderungsprotokoll tells parts of the settings apart by their id alone,
 * so none may be there twice, and no file makes one up for itself.
 */
import { describe, expect, it } from "vitest";
import {
  SETTING_NAMES,
  settingId,
} from "../../../app/[locale]/api/dashboard/_settingIds";
import {
  APP,
  BACKEND,
  codeOf,
  short,
  sourcesIn,
} from "../../__tests__/sources";

describe("the ids of the settings in the Änderungsprotokoll", () => {
  it("are each there once", () => {
    const ids = SETTING_NAMES.map(settingId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^0{22}\d{2}$/);
  });

  it("are written down in one place only", () => {
    const own = [...sourcesIn(APP), ...sourcesIn(BACKEND)].filter((file) =>
      /["'`]0{20,}\d{1,4}["'`]/.test(codeOf(file))
    );
    expect(own.map(short)).toEqual([]);
  });
});
