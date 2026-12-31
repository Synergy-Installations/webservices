import { DELETED_ACCOUNT } from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import {
  canManageOffers,
  canSeePrices,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  closedSince,
  closingChecks,
} from "@com.synergy/frontend-backend-dashboard/closing/closing";
import {
  loadClosingFacts,
  loadComparison,
  loadPostCalculation,
} from "@com.synergy/frontend-backend-dashboard/closing/closingData";
import {
  ClosingError,
  readClosing,
} from "@com.synergy/frontend-backend-dashboard/closing/closingStore";
import { comparisonTotals } from "@com.synergy/frontend-backend-dashboard/closing/comparison";
import { offerName } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { PdfError } from "@com.synergy/frontend-backend-dashboard/pdf/htmlToPdf";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { loadFeatures } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { json } from "../../../_auth";
import type { OrderGate } from "../../../_order";
import { namesOf } from "../../../_stepView";
import { failed } from "../../../_submitWrite";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

/** Sentences for the user stay; everything else goes to the log. */
export function closingFailed(error: unknown): Response {
  if (error instanceof ClosingError || error instanceof PdfError) {
    return json({ success: false, error: error.message }, error.status);
  }
  return failed(error);
}

/** The list of what is there and what is missing, as it is now. */
export async function checksOf(submitId: string) {
  const [facts, features] = await Promise.all([
    loadClosingFacts(submitId),
    loadFeatures(),
  ]);
  return closingChecks(
    facts,
    (feature: FeatureKey) => features[feature].active
  );
}

/**
 * The page „Abschluss“. Without the right to see prices, the comparison and
 * the costs are not part of the answer.
 */
export async function answerWithClosing(gate: OrderGate): Promise<Response> {
  const { submitId, ctx, mayManage } = gate;
  const closing = await readClosing(submitId);
  const [checks, comparison, names] = await Promise.all([
    checksOf(submitId),
    canSeePrices(ctx) ? loadComparison(submitId, closing) : null,
    namesOf(new Set(closing.entries.map(({ by }) => by))),
  ]);
  return json({
    success: true,
    data: {
      mayManage,
      revision: closing.revision,
      isClosed: !!closedSince(closing.entries),
      entries: closing.entries.map(({ by, ...entry }) => ({
        ...entry,
        byName: names.get(by) ?? say(DELETED_ACCOUNT),
      })),
      checks,
      prices: comparison && {
        mayDecide: canManageOffers(ctx),
        offer: comparison.offer && {
          name: offerName(comparison.offer),
          title: comparison.offer.content.title,
        },
        rows: comparison.rows,
        totals: comparisonTotals(comparison.rows),
        calculation: await loadPostCalculation(comparison),
      },
    },
  });
}
