import { DELETED_ACCOUNT } from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import { canSeePrices } from "@com.synergy/frontend-backend-dashboard/access";
import {
  extraServicesFor,
  mayEditExtra,
} from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import {
  readExtraServices,
  readWorkTimes,
} from "@com.synergy/frontend-backend-dashboard/orders/workStore";
import { mayEditWorkTime } from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { omitFields } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  approvalState,
  customerCompanyOf,
  extraRef,
} from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import { json } from "../../../_auth";
import type { OrderGate } from "../../../_order";
import { namesOf } from "../../../_stepView";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

/** Who asks, as the rules of the extra work want it. */
export const actorOf = ({ role, mayManage, ctx }: OrderGate) => ({
  role,
  mayManage,
  dbUserId: ctx.dbUserId,
});

/**
 * What was done on site, as this user may see it: customers only what the
 * office shows them, and nobody but the office a price.
 */
export async function answerWithWork(
  gate: OrderGate,
  status = 200
): Promise<Response> {
  const { submitId, role, mayManage, ctx } = gate;
  const actor = actorOf(gate);
  const isCustomer = role === "customer";
  const [services, times, customerCompany] = await Promise.all([
    readExtraServices(submitId),
    isCustomer ? [] : readWorkTimes(submitId),
    isCustomer ? customerCompanyOf(submitId) : null,
  ]);
  const names = isCustomer
    ? new Map<string, string>()
    : await namesOf(
        new Set([...services, ...times].map((entry) => entry.createdBy))
      );
  const seesPrices = canSeePrices(ctx);
  const editable = new Set(
    services
      .filter((service) => mayEditExtra(actor, service))
      .map((service) => service._id)
  );
  const writers = new Map(
    services.map((service) => [service._id, names.get(service.createdBy)])
  );
  return json(
    {
      success: true,
      data: {
        role,
        mayManage,
        mayPrice: mayManage && seesPrices,
        services: extraServicesFor(role, seesPrices, services).map(
          (service) => ({
            ...omitFields(service, ["createdBy"]),
            mayEdit: editable.has(service._id ?? ""),
            ...(isCustomer
              ? // A second person of the company has to agree.
                approvalState(
                  customerCompany,
                  extraRef({
                    _id: service._id ?? "",
                    sharedAt: service.sharedAt ?? null,
                  }),
                  ctx.dbUserId
                )
              : { createdByName: writers.get(service._id ?? "") ?? null }),
          })
        ),
        times: times.map((time) => ({
          ...omitFields(time, ["createdBy"]),
          mayEdit: mayEditWorkTime(actor, time),
          createdByName: names.get(time.createdBy) ?? say(DELETED_ACCOUNT),
        })),
      },
    },
    status
  );
}
