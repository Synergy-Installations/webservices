import { beforeEach, describe, expect, it, vi } from "vitest";

const { deleted, session, model } = vi.hoisted(() => {
  const deleted: { model: string; filter: any; options: any }[] = [];
  /** A model that only remembers what was deleted from it. */
  const model = (name: string) => {
    const remember = async (filter: any, options: any) => {
      deleted.push({ model: name, filter, options });
      return { deletedCount: 1 };
    };
    return {
      default: {
        find: () => ({
          select: () => ({ session: () => ({ lean: async () => [] }) }),
        }),
        deleteMany: remember,
        deleteOne: remember,
      },
    };
  };
  return { deleted, model, session: { id: "session" } };
});
vi.mock("../../db/models/submit", () => model("submit"));
vi.mock("../../db/models/booking", () => model("booking"));
vi.mock("../../db/models/teamDayOccupancy", () => model("occupancy"));
vi.mock("../../db/models/team", () => model("team"));
vi.mock("../../db/models/step", () => model("step"));
vi.mock("../../db/models/chat", () => model("chat"));
vi.mock("../../db/models/message", () => model("message"));
vi.mock("../../db/models/vault", () => model("vault"));
vi.mock("../../db/models/asset", () => model("asset"));
vi.mock("../../db/models/invitation", () => model("invitation"));

import mongoose from "mongoose";
import { deleteSubmitWithBookings } from "../booking";

const ID = "65a1b2c3d4e5f60718293a4b";

beforeEach(() => {
  deleted.length = 0;
  vi.spyOn(mongoose, "startSession").mockResolvedValue({
    ...session,
    withTransaction: async (run: () => Promise<unknown>) => run(),
    endSession: async () => undefined,
  } as any);
});

describe("deleteSubmitWithBookings", () => {
  it("leaves nothing of the Submit behind, in one transaction", async () => {
    await expect(deleteSubmitWithBookings(ID)).resolves.toMatchObject({
      deletedSubmit: 1,
    });
    expect(deleted.map((entry) => entry.model).sort()).toEqual([
      "asset",
      "booking",
      "chat",
      "invitation",
      "message",
      "occupancy",
      "step",
      "submit",
      "vault",
    ]);
    for (const { model: name, filter, options } of deleted) {
      expect(options.session, name).toMatchObject(session);
      expect(JSON.stringify(filter), name).toContain(ID);
    }
  });
});
