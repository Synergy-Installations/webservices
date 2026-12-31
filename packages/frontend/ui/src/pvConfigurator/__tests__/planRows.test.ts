import { describe, expect, it } from "vitest";
import {
  EMPTY_PV_PLAN,
  newPvArea,
  type PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  planRows,
  pvFormats,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { textsIn } from "./texts";

const plan: PvPlan = {
  ...EMPTY_PV_PLAN,
  situation: "house",
  postalCode: "1130",
  consumptionKwh: 5000,
  areas: [
    { ...newPvArea("area-1"), areaM2: 60 },
    {
      ...newPvArea("area-2", "flat"),
      mode: "modules",
      moduleCount: 10,
      azimuth: -90,
      offMonths: [0, 11],
      active: false,
    },
  ],
  size: { kwp: 8, storageKwh: 10 },
};

/** Units are kept together with a non-breaking space. */
const spaces = (text: string): string => text.replace(/ /g, " ");

describe("planRows", () => {
  it("describes the plan in German", () => {
    const rows = planRows(plan, textsIn("at-AT"), pvFormats("at-AT"));
    expect(rows.map(({ key }) => key)).toEqual([
      "building",
      "consumption",
      "area-1",
      "area-2",
      "system",
      "production",
      "autarky",
      "ownUse",
    ]);
    const text = Object.fromEntries(
      rows.map(({ key, value }) => [key, spaces(value).replace(/­/g, "")])
    );
    expect(text.building).toBe("Einfamilienhaus, 1130");
    expect(text.consumption).toBe("5.000 kWh im Jahr");
    expect(text["area-1"]).toBe(
      "Schrägdach (Ziegel), 60 m², 13,8 kWp, Süden, 30° Neigung"
    );
    expect(text["area-2"]).toContain("Osten");
    expect(text["area-2"]).toContain("nicht eingerechnet");
    expect(text.system).toBe("8 kWp mit 10 kWh Speicher");
  });

  it("describes the plan in English", () => {
    const rows = planRows(plan, textsIn("en"), pvFormats("en"));
    const production = rows.find(({ key }) => key === "production");
    expect(spaces(production?.value ?? "")).toMatch(/^\d,\d{3} kWh/);
  });

  it("names the country of a foreign postal code", () => {
    const own = {
      configurator: "k1",
      name: "Eigener",
      country: "DE" as const,
      module: null,
      extras: [],
      storageSizes: [],
      ownUsePercent: null,
      yieldKwh: null,
    };
    const [building] = planRows(
      { ...plan, postalCode: "80331", own },
      textsIn("at-AT"),
      pvFormats("at-AT")
    );
    expect(building.value).toBe("Einfamilienhaus, DE 80331");
  });

  it("stays empty without any answer", () => {
    expect(
      planRows(EMPTY_PV_PLAN, textsIn("at-AT"), pvFormats("at-AT"))
    ).toEqual([]);
  });
});
