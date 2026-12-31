import { NextRequest } from "next/server";
import { canSeePrices } from "@com.synergy/frontend-backend-dashboard/access";
import ExtraServiceModel from "@com.synergy/frontend-backend-dashboard/models/extraService";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  EXTRA_LIMITS,
  ExtraService,
  extraStateLabel,
  extraStep,
  isExtraAction,
  mayEditExtra,
  parseExtraPrice,
  parseExtraService,
} from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import { parseOrderPhotos } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { readExtraServices } from "@com.synergy/frontend-backend-dashboard/orders/workStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  agree,
  extraRef,
} from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import { recordChanges } from "../../../../_audit";
import { json } from "../../../../_auth";
import { guestFailed } from "../../../../_guests";
import { OrderGate, openOrder } from "../../../../_order";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../../../_submitWrite";
import { nameOf } from "../../../../_people";
import { actorOf, answerWithWork } from "../../work/_work";
import { projectRoute } from "../../../../_company";

type Params = { params: { id: string; serviceId: string } };

const CHANGED =
  "Das hat gerade jemand geändert. Bitte die Seite neu laden und noch einmal versuchen.";
const conflict = (error = CHANGED) => json({ success: false, error }, 409);

async function open(req: NextRequest, { params }: Params) {
  const gate = await openOrder(
    req,
    params.id,
    "extraServices",
    ["office", "crew", "customer"],
    [params.serviceId]
  );
  if ("error" in gate) return gate;
  const service = (await readExtraServices(gate.submitId)).find(
    (entry) => entry._id === params.serviceId
  );
  // The customer does not learn of entries they are not shown.
  if (!service || (gate.role === "customer" && !service.sharedAt)) {
    return { error: notFound() };
  }
  return {
    gate,
    service,
    filter: { _id: service._id, submitId: gate.submitId },
  };
}

/** What the customer sees or confirms goes into the Änderungsprotokoll. */
const recordStep = (
  gate: OrderGate,
  before: ExtraService,
  after: ExtraService
) =>
  recordChanges(
    gate.ctx,
    {
      entityType: "document",
      entityId: before._id,
      submitId: gate.submitId,
    },
    "update",
    "release",
    [
      {
        key: "Stand",
        before: extraStateLabel(before),
        after: extraStateLabel(after),
      },
    ],
    `Zusatzleistung vom ${before.day}`
  );

/**
 * { action } moves it on (orders/extraServices.ts); with "check" the office
 * may send the { price } along. Anything else changes what was written down.
 */
async function handlePatch(req: NextRequest, context: Params) {
  const opened = await open(req, context);
  if ("error" in opened) return opened.error;
  const { gate, service, filter } = opened;
  const actor = actorOf(gate);
  try {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();

    if (body.action !== undefined) {
      if (!isExtraAction(body.action)) return badRequest();
      if (body.action === "confirm" && (await needsSignature())) {
        return conflict("Bitte unterschreiben Sie dafür am Bildschirm.");
      }
      const step = extraStep(body.action, actor, service, {
        reason: body.reason,
        now: new Date(),
        name: body.action === "confirm" ? await nameOf(gate.ctx.dbUserId) : "",
      });
      if ("error" in step) {
        return step.isForbidden ? forbidden(step.error) : conflict(step.error);
      }
      const update: Partial<ExtraService> = { ...step.update };
      if (body.action === "check" && body.price !== undefined) {
        if (!canSeePrices(gate.ctx)) {
          return forbidden("Preise eintragen darf nur, wer Preise sieht.");
        }
        const price = parseExtraPrice(body.price);
        if ("error" in price) return badRequest(price.error);
        update.price = price.value;
      }
      if (
        body.action === "confirm" &&
        !(await agree(
          gate.submitId,
          // Customers never see an amount here, so nobody can go by one.
          {
            ref: extraRef(service),
            cents: null,
            name: await nameOf(gate.ctx.dbUserId),
          },
          gate.ctx
        ))
      ) {
        return await answerWithWork(gate);
      }
      const { matchedCount } = await ExtraServiceModel.updateOne(
        { ...filter, ...step.filter },
        { $set: update },
        { runValidators: true }
      );
      if (!matchedCount) return conflict();
      await recordStep(gate, service, { ...service, ...update });
      return await answerWithWork(gate);
    }

    if (!mayEditExtra(actor, service)) return notEditable(service);
    const input = parseExtraService(body);
    if ("error" in input) return badRequest(input.error);
    const { matchedCount } = await ExtraServiceModel.updateOne(
      { ...filter, sharedAt: null, state: service.state },
      {
        $set: {
          ...input.value,
          ...("photos" in body
            ? {
                photos: parseOrderPhotos(
                  body.photos,
                  gate.submitId,
                  EXTRA_LIMITS.photos
                ),
              }
            : {}),
          // Whoever changes it after the check asks for a new one.
          ...(service.state === "returned" ||
          (service.state === "checked" && !gate.mayManage)
            ? { state: "open", reason: "" }
            : {}),
        },
      },
      { runValidators: true }
    );
    return matchedCount ? await answerWithWork(gate) : conflict();
  } catch (error) {
    return guestFailed(error);
  }
}

async function handleDelete(req: NextRequest, context: Params) {
  const opened = await open(req, context);
  if ("error" in opened) return opened.error;
  const { gate, service, filter } = opened;
  if (!mayEditExtra(actorOf(gate), service)) return notEditable(service);
  try {
    const { deletedCount } = await ExtraServiceModel.deleteOne({
      ...filter,
      sharedAt: null,
      state: service.state,
    });
    return deletedCount ? await answerWithWork(gate) : conflict();
  } catch (error) {
    return failed(error);
  }
}

const notEditable = (service: ExtraService) =>
  forbidden(
    service.sharedAt
      ? "Der Kunde sieht das schon. Zuerst die Freigabe zurücknehmen."
      : "Ändern kann das nur das Büro oder wer es eingetragen hat, solange es nicht geprüft ist."
  );

/** Then it goes through `signatures/sign`. */
const needsSignature = async (): Promise<boolean> =>
  (await isFeatureOn("signatures")) &&
  (await featureConfig("signatures")).extraServices;

export const PATCH = projectRoute(handlePatch);
export const DELETE = projectRoute(handleDelete);
