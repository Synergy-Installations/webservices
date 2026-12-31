import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ doc: null as any, reads: 0 }));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
vi.mock("../../db/models/pvPriceList", () => ({
  PV_PRICE_LIST_ID: "pvPriceList",
  default: {
    findById: () => ({
      lean: async () => {
        db.reads += 1;
        return db.doc;
      },
    }),
    updateOne: async (_filter: unknown, { $set }: any) => {
      db.doc = { _id: "pvPriceList", ...$set };
    },
    deleteOne: async () => {
      db.doc = null;
    },
  },
}));

import type { PvPriceList } from "../prices";
import {
  loadPriceList,
  loadPriceListInfo,
  removePriceList,
  savePriceList,
} from "../priceListStore";

/** Invented numbers; a name with a dot must survive the database. */
const table = [
  [
    [1, 1, 0, 1],
    [1, 1, 1, 1],
  ],
  [
    [2, 2, 0, 2],
    [2, 2, 2, 2],
  ],
];
const list: PvPriceList = {
  KW: [5, 10],
  ST: [0, 10],
  CONS: ["Ziegel"],
  stand: "2026-01-31",
  P: { Privat: { "A 3.0": table }, Firma: { "A 3.0": table } },
  C: { Privat: { "A 3.0": [0] }, Firma: { "A 3.0": [0] } },
};

describe("price list store", () => {
  beforeEach(async () => {
    await removePriceList();
    db.reads = 0;
  });

  it("is empty until a list is uploaded", async () => {
    expect(await loadPriceList()).toBeNull();
    expect(await loadPriceListInfo()).toBeNull();
  });

  it("returns a new list at once and describes it without prices", async () => {
    expect(await loadPriceList()).toBeNull();
    await savePriceList(list);
    expect(await loadPriceList()).toEqual(list);
    expect(await loadPriceListInfo()).toEqual({
      stand: "2026-01-31",
      systems: ["A 3.0"],
      maxKwp: 10,
      maxStorageKwh: 10,
      uploadedAt: expect.any(String),
    });
    await removePriceList();
    expect(await loadPriceList()).toBeNull();
  });

  it("reads the database once for many prices", async () => {
    await savePriceList(list);
    await loadPriceList();
    await loadPriceList();
    await loadPriceList();
    expect(db.reads).toBe(1);
  });

  it("never calculates with a broken list", async () => {
    db.doc = { json: "{}", uploadedAt: new Date() };
    await expect(loadPriceList()).rejects.toThrow("broken");
  });
});
