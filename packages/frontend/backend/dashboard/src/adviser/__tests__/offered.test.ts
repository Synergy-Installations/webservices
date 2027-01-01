import { beforeEach, describe, expect, it, vi } from "vitest";
import { shippedService, startServices } from "../../services/shipped";
import { fundingFor, offeredProducts } from "../offered";

const loadSetup = vi.fn();
const loadFeatures = vi.fn();
vi.mock("../../platform/featureStore", () => ({
  loadFeatures: () => loadFeatures(),
}));
vi.mock("../../builder/setupStore", () => ({
  loadSetup: (part: string) => loadSetup(part),
}));

const on = (key: "waermepumpe" | "speicher" | "klima") => ({
  ...shippedService(key),
  isOn: true,
});

describe("what fits the services of a company", () => {
  it("names Wärmepumpe and Stromspeicher only where they are offered", () => {
    expect(offeredProducts(startServices())).toEqual(["renovation", "tariff"]);
    expect(offeredProducts([on("waermepumpe"), on("klima")])).toEqual([
      "heat-pump",
      "renovation",
      "tariff",
    ]);
    // Renamed by the company, and another one that is switched off.
    expect(
      offeredProducts([
        { key: "akku", origin: "speicher", isOn: true },
        { ...on("waermepumpe"), isOn: false },
      ])
    ).toEqual(["storage", "renovation", "tariff"]);
  });

  it("leaves out funding for what nobody offers", () => {
    const entries = [
      { id: "1", products: ["heat-pump", "storage"] as const },
      { id: "2", products: ["heat-pump"] as const },
    ].map((entry) => ({ ...entry, products: [...entry.products] }));
    expect(fundingFor(entries, ["storage"])).toEqual([
      { id: "1", products: ["storage"] },
    ]);
    expect(fundingFor(entries, null)).toEqual(entries);
  });
});

describe("the switches for visitors", () => {
  const FEATURES = {
    services: { active: true },
    adviser: { active: true },
    adviserHeatPump: { active: true },
    adviserStorage: { active: true },
    adviserTariff: { active: true },
    pvConfigurator: { active: true },
  };
  beforeEach(() => {
    loadFeatures.mockResolvedValue(FEATURES);
    loadSetup.mockResolvedValue({ services: [on("speicher")] });
  });

  it("are the same while „Leistungen“ is off", async () => {
    const off = { ...FEATURES, services: { active: false } };
    loadFeatures.mockResolvedValue(off);
    const { loadOffered, loadVisitorFeatures } =
      await import("../offeredStore");
    expect(await loadVisitorFeatures()).toBe(off);
    expect(await loadOffered()).toBeNull();
  });

  it("close the topics nobody offers, and nothing else", async () => {
    const { loadVisitorFeatures } = await import("../offeredStore");
    expect(await loadVisitorFeatures()).toEqual({
      ...FEATURES,
      adviserHeatPump: { active: false },
    });
  });
});
