import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { api } from "@com.synergy/frontend-backend-dashboard/api/api";
import "@com.synergy/frontend-backend-dashboard/api/requests";
import "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import "@com.synergy/frontend-backend-dashboard/api/message";
import { pageTexts } from "@com.synergy/frontend-backend-dashboard/language/en/pages";
import {
  TOUR_CHAPTERS,
  TOUR_PLACES,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import { SETTINGS_SECTIONS } from "../../settings/sections";
import { dashboardMenu } from "../../shared/layout/menu";
import type { Viewer } from "../../shared/viewer";
import { SUBMIT_TABS } from "../../submits/tabs/submitTabs";
import { isFarDown, isSameBox } from "../places";

const SOURCES = join(__dirname, "../..");
const code = (readdirSync(SOURCES, { recursive: true }) as string[])
  .filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"))
  .map((file) => readFileSync(join(SOURCES, file), "utf8"))
  .join("\n");

const EVERYTHING: Viewer = {
  isAdmin: true,
  isOperator: false,
  isMontageAdmin: true,
  canViewMontageCalendar: true,
  canSeePrices: true,
  canManageOffers: true,
  canSeeContacts: true,
  canSearchUsers: true,
  canSignUpTeam: false,
  isWithoutCompany: false,
  hasJobs: true,
};
const menu = dashboardMenu(EVERYTHING, () => true);

/** Places named after the entry of a list. */
const NAMED: Record<string, { mark: string; keys: readonly string[] }> = {
  menu: {
    mark: "`menu-${key}`",
    keys: [...menu.main, ...menu.office].map(({ key }) => key),
  },
  tab: {
    mark: "data-tour={`tab-${key}`}",
    keys: SUBMIT_TABS.map(({ key }) => key),
  },
  settings: {
    mark: "data-tour={`settings-${key}`}",
    keys: SETTINGS_SECTIONS.map(({ key }) => key),
  },
};

const isThere = (place: string): boolean => {
  if (
    [`data-tour="${place}"`, `tourPlace="${place}"`, `place="${place}"`].some(
      (mark) => code.includes(mark)
    )
  ) {
    return true;
  }
  const [list, ...key] = place.split("-");
  const named = NAMED[list];
  return (
    !!named && code.includes(named.mark) && named.keys.includes(key.join("-"))
  );
};

describe("the places of the „Rundgang“", () => {
  it("are all marked on a page", () => {
    expect(TOUR_PLACES.length).toBeGreaterThan(15);
    expect(TOUR_PLACES.filter((place) => !isThere(place))).toEqual([]);
  });

  it("would be missed", () => {
    expect(isThere("menu-nothing")).toBe(false);
    expect(isThere("somewhere")).toBe(false);
  });

  it("things to save are saved by a page", () => {
    const names = TOUR_CHAPTERS.flatMap(({ steps }) =>
      steps.flatMap(({ goal }) => (goal.by === "save" ? goal.what : []))
    );
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(api.endpoints).toHaveProperty(name);
  });

  it("every chapter speaks English too", () => {
    const texts = TOUR_CHAPTERS.flatMap(({ title, short, steps }) => [
      title,
      short,
      ...steps.flatMap((step) => [
        step.title,
        step.text,
        ...(step.goal.by === "ask" ? [step.goal.question] : []),
      ]),
    ]);
    expect(texts.filter((text) => !pageTexts[text])).toEqual([]);
  });
});

describe("the panel", () => {
  const box = { top: 100, left: 0, width: 50, height: 40 };

  it("goes up when its place is far down", () => {
    expect(isFarDown(null, 800)).toBe(false);
    expect(isFarDown(box, 800)).toBe(false);
    expect(isFarDown({ ...box, top: 700 }, 800)).toBe(true);
    // A long list that starts at the top stays readable from there.
    expect(isFarDown({ ...box, height: 3000 }, 800)).toBe(false);
  });

  it("only moves when the place has moved", () => {
    expect(isSameBox(null, null)).toBe(true);
    expect(isSameBox(box, null)).toBe(false);
    expect(isSameBox(box, { ...box })).toBe(true);
    expect(isSameBox(box, { ...box, top: 101 })).toBe(false);
  });
});
