import { beforeEach, describe, expect, it, vi } from "vitest";

const { deleted, session, model, issued } = vi.hoisted(() => {
  /** A released invoice, if there is one. */
  const issued: { invoice: unknown; incoming: unknown } = {
    invoice: null,
    incoming: null,
  };
  const deleted: { model: string; filter: any; options: any }[] = [];
  /** A model that only remembers what was deleted from it. */
  const model = (name: string) => {
    const remember = async (filter: any, options: any) => {
      deleted.push({ model: name, filter, options });
      return { deletedCount: 1 };
    };
    return {
      default: {
        modelName: name,
        find: () => ({
          select: () => ({ session: () => ({ lean: async () => [] }) }),
        }),
        findOne: () => ({
          session: () => ({ lean: async () => issued.invoice }),
        }),
        findById: () => ({ lean: async () => ({ data: {} }) }),
        deleteMany: remember,
        deleteOne: remember,
        // Files are only written down for the night after.
        updateOne: (filter: any, _change: any, options: any) =>
          remember(filter, options),
      },
    };
  };
  return { deleted, issued, model, session: { id: "session" } };
});
vi.mock("../../db/models/submit", () => model("submit"));
vi.mock("../../db/models/booking", () => model("booking"));
vi.mock("../../db/models/teamDayOccupancy", () => model("occupancy"));
vi.mock("../../db/models/team", () => model("team"));
vi.mock("../../db/models/equipment", () => model("equipment"));
vi.mock("../../db/models/equipmentDay", () => model("equipmentDay"));
vi.mock("../../db/models/step", () => model("step"));
vi.mock("../../db/models/chat", () => model("chat"));
vi.mock("../../db/models/message", () => model("message"));
vi.mock("../../db/models/vault", () => model("vault"));
vi.mock("../../db/models/asset", () => model("asset"));
vi.mock("../../db/models/assistantChat", () => model("assistantChat"));
vi.mock("../../db/models/assistantPastChat", () => model("assistantPastChat"));
vi.mock("../../db/models/assistantUpload", () => model("assistantUpload"));
vi.mock("../../db/models/invitation", () => model("invitation"));
vi.mock("../../db/models/accessRequest", () => model("accessRequest"));
vi.mock("../../db/models/billOfMaterials", () => model("billOfMaterials"));
vi.mock("../../db/models/extraService", () => model("extraService"));
vi.mock("../../db/models/workTime", () => model("workTime"));
vi.mock("../../db/models/customValues", () => model("customValues"));
vi.mock("../../db/models/automationRun", () => model("automationRun"));
vi.mock("../../db/models/processRun", () => model("processRun"));
vi.mock("../../db/models/processStep", () => model("processStep"));
vi.mock("../../db/models/workDocument", () => model("workDocument"));
vi.mock("../../db/models/handoverFolder", () => model("handoverFolder"));
vi.mock("../../db/models/materialRequest", () => model("materialRequest"));
vi.mock("../../db/models/projectRequest", () => model("projectRequest"));
vi.mock("../../db/models/offer", () => model("offer"));
vi.mock("../../db/models/fileAccess", () => model("fileAccess"));
vi.mock("../../db/models/messageRead", () => model("messageRead"));
vi.mock("../../db/models/invoice", () => model("invoice"));
vi.mock("../../db/models/projectClosing", () => model("projectClosing"));
vi.mock("../../db/models/checkNote", () => model("checkNote"));
vi.mock("../../db/models/failure", () => model("failure"));
vi.mock("../../db/models/incomingInvoice", () => ({
  default: {
    modelName: "incomingInvoice",
    findOne: () => ({
      session: () => ({ lean: async () => issued.incoming }),
    }),
  },
}));
vi.mock("../../db/models/guestAssignment", () => model("guestAssignment"));
vi.mock("../../db/models/acceptance", () => model("acceptance"));
vi.mock("../../db/models/payment", () => model("payment"));
vi.mock("../../db/models/invoiceLetter", () => model("invoiceLetter"));
vi.mock("../../db/models/signedDocument", () => model("signedDocument"));
vi.mock("../../db/models/searchEntry", () => model("searchEntry"));
vi.mock("../../db/models/task", () => model("task"));
vi.mock("../../db/models/notice", () => model("notice"));
vi.mock("../../db/models/fileRemoval", () => model("fileRemoval"));

import mongoose from "mongoose";
import { runAsCompany } from "../../platform/companyContext";
import { DeletionRefused } from "../../platform/deletionStep";
import { SUBMIT_DELETION_STEPS } from "../../platform/submitDeletion";
import { deleteSubmitWithBookings } from "../booking";

const deleteIt = () =>
  runAsCompany("synergie", () => deleteSubmitWithBookings(ID));

const ID = "65a1b2c3d4e5f60718293a4b";

beforeEach(() => {
  deleted.length = 0;
  issued.invoice = null;
  issued.incoming = null;
  vi.spyOn(mongoose, "startSession").mockResolvedValue({
    ...session,
    withTransaction: async (run: () => Promise<unknown>) => run(),
    endSession: async () => undefined,
  } as any);
});

describe("deleteSubmitWithBookings", () => {
  it("leaves nothing of the Submit behind, in one transaction", async () => {
    await expect(deleteIt()).resolves.toMatchObject({
      deletedSubmit: 1,
    });
    const models = deleted.map((entry) => entry.model);
    expect(models).toEqual(
      expect.arrayContaining([
        "accessRequest",
        "asset",
        "assistantChat",
        "assistantPastChat",
        "assistantUpload",
        "billOfMaterials",
        "booking",
        "chat",
        "extraService",
        "handoverFolder",
        "acceptance",
        "signedDocument",
        "payment",
        "invoiceLetter",
        "fileAccess",
        "messageRead",
        "invitation",
        "message",
        "occupancy",
        "step",
        "vault",
        "workDocument",
        "workTime",
        "customValues",
        "automationRun",
        // What a Subfirma billed stops the deletion instead.
        ...SUBMIT_DELETION_STEPS.map((step) => step.model).filter(
          (name) => name !== "incomingInvoice"
        ),
      ])
    );
    // The Anfrage itself goes last.
    expect(models[models.length - 1]).toBe("submit");
    for (const { model: name, filter, options } of deleted) {
      expect(options.session, name).toMatchObject(session);
      expect(JSON.stringify(filter), name).toContain(ID);
    }
  });

  it("keeps an Anfrage with a released invoice", async () => {
    issued.invoice = { _id: "invoice" };
    // Thrown inside of the transaction, so everything stays.
    await expect(deleteIt()).rejects.toThrow(DeletionRefused);
    const models = deleted.map((entry) => entry.model);
    expect(models).not.toContain("invoice");
    expect(models).not.toContain("submit");
  });

  it("keeps an Anfrage with the invoice of a Subfirma", async () => {
    issued.incoming = { _id: "incoming" };
    await expect(deleteIt()).rejects.toThrow(DeletionRefused);
    expect(deleted.map((entry) => entry.model)).not.toContain("submit");
  });
});
