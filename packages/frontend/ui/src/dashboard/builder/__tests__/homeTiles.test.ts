import { describe, expect, it } from "vitest";
import { OPERATOR_COMPANY } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { movedKeys } from "../ArrangeList";
import { tileRows, visibleTiles } from "../homeTiles";
import { sampleViewer } from "../sampleViewers";

const list = (over = {}) => ({ order: [], names: {}, hidden: [], ...over });
const { viewer } = sampleViewer("admin", OPERATOR_COMPANY);
const rows = (...args: Parameters<typeof visibleTiles>) =>
  tileRows(visibleTiles(...args)).map((row) => row.map(({ key }) => key));

describe("the start page", () => {
  it("is as before while „Menü und Startseite“ is off", () => {
    const isOn = (key: string) => key !== "menuEditor" && key !== "todayPage";
    expect(rows(viewer, isOn, null, null)).toEqual([
      ["myTasks", "accessRequests", "teamApplications"],
      ["status"],
      ["submits"],
    ]);
  });

  it("goes by the company first, then by the person", () => {
    const small = ["myTasks", "accessRequests", "teamApplications"];
    const company = list({
      order: ["submits", ...small, "unread", "appointments"],
      hidden: ["status"],
    });
    const own = list({
      order: ["unread", "submits", ...small],
      hidden: ["appointments"],
    });
    expect(rows(viewer, () => true, company, own)).toEqual([
      ["unread", "waiting", "quiet"],
      ["submits"],
      ["myTasks", "accessRequests", "teamApplications"],
    ]);
  });

  it("a person cannot bring back what the company took away", () => {
    const tiles = visibleTiles(
      viewer,
      () => true,
      list({ hidden: ["status"] }),
      list({ order: ["status"] })
    );
    expect(tiles.map(({ key }) => key)).not.toContain("status");
  });
});

describe("sampleViewer", () => {
  it("knows what the kinds of people see", () => {
    const of = (role: any, roles?: any) =>
      sampleViewer(role, OPERATOR_COMPANY, roles);
    expect(of("office").viewer).toMatchObject({
      isAdmin: false,
      canManageOffers: true,
    });
    expect(of("crew").viewer.canViewMontageCalendar).toBe(true);
    expect(of("customer")).toMatchObject({
      viewer: { canSignUpTeam: true, canSeePrices: false },
      tabs: { isCustomer: true, isOnTeam: false },
    });
    const planner = { id: "a", name: "Planung", rights: ["offer:*"] };
    expect(of("role:a", [planner]).viewer).toMatchObject({
      isAdmin: false,
      canSeePrices: true,
    });
  });
});

describe("movedKeys", () => {
  it("changes places with the neighbour and stays inside the list", () => {
    expect(movedKeys(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(movedKeys(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});
