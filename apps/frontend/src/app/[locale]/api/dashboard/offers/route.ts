import { NextRequest } from "next/server";
import { canReadSubmit } from "@com.synergy/frontend-backend-dashboard/access";
import type { SubmitAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { listOffers } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import {
  newestVersions,
  summarize,
} from "@com.synergy/frontend-backend-dashboard/offers/offerSummary";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getClerkEmailAddresses, json } from "../_auth";
import { failed } from "../_submitWrite";
import { openPrices } from "../partners/_prices";
import { companyRoute } from "../_company";

/**
 * The newest version of every offer, for the menu page „Angebote“. Who may
 * not read all Anfragen only gets the offers of those they may read.
 */
async function handleGet(req: NextRequest) {
  const opened = await openPrices(req, "read", ["offers"]);
  if ("error" in opened) return opened.error;
  const { ctx } = opened;
  try {
    const [all, { priceMaxAgeDays }] = await Promise.all([
      listOffers(),
      featureConfig("dealers"),
    ]);
    const offers = newestVersions(all);
    const submits = await Submit.find(
      { _id: { $in: offers.map(({ submitId }) => submitId) } },
      `emailAddress visibility members ${SUBMIT_HEADING_FIELDS}`
    ).lean<
      (SubmitAccessShape & {
        _id: unknown;
        title?: string | null;
        data?: unknown;
        manual?: unknown;
      })[]
    >();
    let addresses: Promise<string[]> | null = null;
    const getAddresses = () =>
      (addresses ??= getClerkEmailAddresses(ctx.userId));
    const projects = new Map<string, string>();
    for (const submit of submits) {
      if (await canReadSubmit(ctx, submit, getAddresses)) {
        projects.set(String(submit._id), submitHeading(submit));
      }
    }
    return json({
      success: true,
      data: offers.flatMap((offer) => {
        const project = projects.get(offer.submitId);
        return project === undefined
          ? []
          : [summarize(offer, project, { maxAgeDays: priceMaxAgeDays })];
      }),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
