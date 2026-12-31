import { describe, expect, it } from "vitest";
import { ENTRY_NAMES } from "@com.synergy/frontend-backend-dashboard/builder/listNames";
import { MENU_ENTRIES } from "../../shared/layout/menu";
import { SUBMIT_TABS } from "../../submits/tabs/submitTabs";
import { HOME_TILES } from "../homeTiles";

const named = (entries: readonly { key: string; label: string }[]) =>
  Object.fromEntries(entries.map(({ key, label }) => [key, label]));

describe("the names in the Änderungsprotokoll", () => {
  it("are those of the menu, the tabs and the tiles", () => {
    expect(ENTRY_NAMES.menu).toEqual(named(MENU_ENTRIES));
    expect(ENTRY_NAMES.tabs).toEqual(named(SUBMIT_TABS));
    expect(ENTRY_NAMES.home).toEqual(named(HOME_TILES));
  });
});
