import { NextRequest } from "next/server";
import { readCalculationInput } from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import {
  mergeCalculated,
  offerTitle,
  textsFor,
} from "@com.synergy/frontend-backend-dashboard/offers/createContent";
import { Offer } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  clearAnswer,
  findOffer,
  noteSent,
  releaseOffer,
  saveDraft,
  setOnHold,
  startVersion,
  withdrawOffer,
} from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { checkPrice } from "@com.synergy/frontend-backend-dashboard/offers/priceCheck";
import { servicesOfInput } from "@com.synergy/frontend-backend-dashboard/offers/serviceCalculation";
import { loadCalculationValues } from "@com.synergy/frontend-backend-dashboard/offers/calculationValuesStore";
import { workNet } from "@com.synergy/frontend-backend-dashboard/offers/lines";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isKeyOf } from "@com.synergy/frontend-backend-dashboard/material/groups";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { calculateNow } from "@com.synergy/frontend-backend-dashboard/offers/newDraft";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { json } from "../../../../../_auth";
import {
  badRequest,
  readJsonBody,
  SubmitWriteGate,
} from "../../../../../_submitWrite";
import { refuse } from "../../../../../partners/_prices";
import {
  emitOfferEvent,
  offerFailed,
  openOffice,
  recordOffer,
  recordRelease,
  sendOffer,
} from "../../_offers";
import { projectRoute } from "../../../../../_company";

/** Making the PDF and sending the mail take their time. */
export const maxDuration = 60;

type Params = { params: { locale: string; id: string; offerId: string } };

interface Call {
  req: NextRequest;
  gate: SubmitWriteGate;
  key: { submitId: string; offerId: string };
  body: Record<string, unknown>;
  locale: string;
}

interface Result {
  offer: Offer;
  /** It worked, but something is left to do. */
  problem?: string | null;
}

const revisionOf = (body: Record<string, unknown>): number =>
  typeof body.revision === "number" ? body.revision : -1;

/** The counter-calculation as it is at the release. */
async function priceCheckOf(offer: Offer) {
  const { calculation, lines } = offer.content;
  if (!calculation) return null;
  return checkPrice(
    calculation,
    await loadCalculationValues(),
    workNet(lines),
    calculation.kwp
  );
}

const ACTIONS: Record<
  string,
  {
    right: "write" | "release";
    run: (call: Call) => Promise<Result | Response>;
  }
> = {
  /** { revision, send }: „Freigeben und senden“ or only „Freigeben“. */
  release: {
    right: "release",
    run: async ({ req, gate, key, body, locale }) => {
      const { ctx } = gate;
      const { before, offer, withdrawn } = await releaseOffer(
        key,
        revisionOf(body),
        {
          by: personAuthor(ctx),
          needsSecondPerson: await isFeatureOn("releaseSecondPerson"),
          priceCheck: await priceCheckOf(await findOffer(key)),
        }
      );
      await recordRelease(ctx, offer, before.release);
      for (const old of withdrawn) await recordRelease(ctx, old, null);
      return body.send === true
        ? sendOffer(req, gate, offer, locale)
        : { offer };
    },
  },
  send: {
    right: "release",
    run: async ({ req, gate, key, locale }) =>
      sendOffer(req, gate, await findOffer(key), locale),
  },
  /** The office gave it to the customer in another way. */
  markSent: {
    right: "release",
    run: async ({ gate, key }) => {
      const before = await findOffer(key);
      const offer = await noteSent(key, personAuthor(gate.ctx), null);
      await recordRelease(gate.ctx, offer, before.release);
      await emitOfferEvent("offerSent", gate.ctx, offer);
      return { offer };
    },
  },
  withdraw: {
    right: "release",
    run: async ({ gate, key }) => {
      const before = await findOffer(key);
      const offer = await withdrawOffer(key, personAuthor(gate.ctx));
      await recordRelease(gate.ctx, offer, before.release);
      return { offer };
    },
  },
  hold: {
    right: "write",
    run: async ({ gate, key }) => {
      const offer = await setOnHold(key, true);
      await recordOffer(gate.ctx, offer, "update", "Auf Eis", "nein", "ja");
      return { offer };
    },
  },
  resume: {
    right: "write",
    run: async ({ gate, key }) => {
      const offer = await setOnHold(key, false);
      await recordOffer(gate.ctx, offer, "update", "Auf Eis", "ja", "nein");
      return { offer };
    },
  },
  newVersion: {
    right: "write",
    run: async ({ gate, key }) => {
      const { validDays } = await featureConfig("offers");
      const offer = await startVersion(key, personAuthor(gate.ctx), validDays);
      await recordOffer(
        gate.ctx,
        offer,
        "create",
        `Fassung ${offer.release.version}`,
        null,
        "Entwurf angelegt"
      );
      return { offer };
    },
  },
  clearAnswer: {
    right: "write",
    run: async ({ gate, key }) => {
      const before = await findOffer(key);
      const offer = await clearAnswer(key);
      await recordOffer(
        gate.ctx,
        offer,
        "update",
        "Antwort des Kunden",
        before.answer?.accepted ? "Zusage" : "Absage",
        null
      );
      return { offer };
    },
  },
  /**
   * { revision, calculation }: calculates again. Lines of the office stay,
   * and texts the office has changed as well.
   */
  recalculate: {
    right: "write",
    run: async ({ gate, key, body }) => {
      const { input, errors } = readCalculationInput(body.calculation);
      if (Object.keys(errors).length) return refuse(errors);
      const { content } = await findOffer(key);
      const old = content.calculation;
      const texts = { ...content.texts };
      if (old) {
        const made = textsFor(old);
        const next = textsFor(input);
        for (const name of Object.keys(next) as (keyof typeof next)[]) {
          if (texts[name] === made[name]) texts[name] = next[name];
        }
      }
      const { lines } = await calculateNow(input);
      const services = servicesOfInput(input);
      return {
        offer: await saveDraft(
          key,
          revisionOf(body),
          {
            ...content,
            title:
              old && content.title === offerTitle(old)
                ? offerTitle(input)
                : content.title,
            texts,
            variant: input.variant,
            customerType: input.customerType,
            tax: input.tax,
            lines: mergeCalculated(content.lines, lines),
            calculation: input,
            services: services.length ? services : undefined,
          },
          personAuthor(gate.ctx)
        ),
      };
    },
  },
};

/** { action, … } from the office, see ACTIONS. */
async function handlePost(req: NextRequest, { params }: Params) {
  const body = await readJsonBody(req);
  if (!isObject(body) || !isKeyOf(ACTIONS, body.action)) return badRequest();
  const { right, run } = ACTIONS[body.action];
  const opened = await openOffice(req, params.id, right, params.offerId);
  if ("error" in opened) return opened.error;
  try {
    const result = await run({
      req,
      gate: opened.gate,
      key: { submitId: params.id, offerId: params.offerId },
      body,
      locale: params.locale,
    });
    if (result instanceof Response) return result;
    return json({
      success: true,
      data: { offer: result.offer, problem: result.problem ?? null },
    });
  } catch (error) {
    return offerFailed(error);
  }
}

export const POST = projectRoute(handlePost);
