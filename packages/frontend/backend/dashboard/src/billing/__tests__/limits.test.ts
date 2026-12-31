import { describe, expect, it } from "vitest";
import { companyLimits, requireRoom, type Room, ROOMS } from "../limits";

describe("limits", () => {
  it("nobody has any yet", async () => {
    expect(await companyLimits()).toMatchObject({
      features: null,
      ownDomain: true,
      singleSignOn: true,
    });
    for (const room of Object.keys(ROOMS) as Room[]) {
      expect(await requireRoom(room), room).toBeNull();
      expect(await requireRoom(room, 1e15), room).toBeNull();
    }
  });
});
