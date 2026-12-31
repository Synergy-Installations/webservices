import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import PvConfigurator from "../../db/models/pvConfigurator";
import { runAsCompany } from "../../platform/companyContext";
import { OPERATOR_ID } from "../../platform/tenant";
import {
  configuratorNames,
  createConfigurator,
  deleteConfigurator,
  findConfigurator,
  loadConfigurator,
  saveConfigurator,
  saveConfiguratorPrices,
  toConfiguratorView,
} from "../configuratorStore";
import { STANDARD_PV_OPTIONS } from "../options";
import { parsePriceList } from "../prices";
import { hasPrices, samplePriceList } from "../samplePriceList";

const db = useMemoryDb([PvConfigurator]);
const OTHER = "0000000000000000000000c2";
const here = <T>(work: () => Promise<T>) => runAsCompany(OPERATOR_ID, work);
const there = <T>(work: () => Promise<T>) => runAsCompany(OTHER, work);
const create = async (name = "Einfamilienhaus") => {
  const made = await createConfigurator(name, STANDARD_PV_OPTIONS);
  if (made === "full") throw new Error("full");
  return made;
};
const list = samplePriceList("2027-01-01");
list.P.Privat.Standard[1][1] = [1000, 0, 0, 0];

beforeEach(() => db.clear());

describe("own PV-Konfiguratoren", () => {
  it("belong to one company", async () => {
    const id = String((await here(() => create()))._id);
    expect(await here(configuratorNames)).toEqual({ [id]: "Einfamilienhaus" });
    await there(async () => {
      expect(await configuratorNames()).toEqual({});
      expect(await findConfigurator(id)).toBeNull();
      expect(await loadConfigurator(id)).toBeNull();
      expect(
        await saveConfigurator(id, 1, {
          name: "Fremd",
          options: STANDARD_PV_OPTIONS,
        })
      ).toBeNull();
      expect(await saveConfiguratorPrices(id, list)).toBeNull();
      await deleteConfigurator(id);
    });
    expect(await here(() => findConfigurator(id))).toMatchObject({
      name: "Einfamilienhaus",
      priceList: null,
    });
  });

  it("hold at once when saved, and not over somebody else's", () =>
    here(async () => {
      const id = String((await create())._id);
      expect((await loadConfigurator(id))?.options.modules).toEqual([]);
      const options = {
        ...STANDARD_PV_OPTIONS,
        modules: [{ key: "a", name: "Modul", wp: 440 }],
      };
      const saved = await saveConfigurator(id, 1, { name: "Neu", options });
      expect(saved?.version).toBe(2);
      expect(await loadConfigurator(id)).toMatchObject({
        shown: { key: id, name: "Neu", modules: options.modules },
      });
      expect(
        await saveConfigurator(id, 1, {
          name: "Alt",
          options: STANDARD_PV_OPTIONS,
        })
      ).toBeNull();
    }));

  it("have their own price list, which a copy takes along", () =>
    here(async () => {
      const first = await create();
      const id = String(first._id);
      expect((await loadConfigurator(id))?.list).toBeNull();
      const priced = await saveConfiguratorPrices(id, list);
      expect((await loadConfigurator(id))?.list).toEqual(list);
      // Somebody typing in the page can still save.
      expect(priced?.version).toBe(1);
      const view = toConfiguratorView(priced!);
      expect(view.prices).toMatchObject({ stand: "2027-01-01" });
      expect(JSON.stringify(view)).not.toContain("1000");
      const copy = await createConfigurator(
        "Kopie",
        STANDARD_PV_OPTIONS,
        priced
      );
      if (copy === "full") throw new Error("full");
      expect((await loadConfigurator(String(copy._id)))?.list).toEqual(list);
      await saveConfiguratorPrices(id, null);
      expect((await loadConfigurator(id))?.list).toBeNull();
    }));
});

describe("the empty price list", () => {
  it("can be filled in and uploaded, but not empty", () => {
    const empty = samplePriceList("2027-01-01");
    expect(parsePriceList(JSON.parse(JSON.stringify(empty)))).toEqual({
      list: empty,
    });
    expect(hasPrices(empty)).toBe(false);
    const filled = samplePriceList("2027-01-01");
    filled.P.Privat.Standard[1][1] = [1000, 0, 0, 0];
    expect(hasPrices(filled)).toBe(false);
    filled.P.Firma.Standard[1][1] = [1000, 0, 0, 0];
    expect(hasPrices(filled)).toBe(true);
  });
});
