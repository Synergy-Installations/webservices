import { offersForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import { offersOfSubmit } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { readExtraServices } from "@com.synergy/frontend-backend-dashboard/orders/workStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import type { StoredAssignment } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import {
  approvalState,
  extraRef,
  offerRef,
} from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";

export async function openOffersFor(
  submitId: string,
  link: StoredAssignment | null,
  { dbUserId }: { dbUserId: string }
) {
  if (!(await isFeatureOn("offers"))) return [];
  const [offers, acceptOnline] = await Promise.all([
    offersOfSubmit(submitId),
    isFeatureOn("offerAcceptOnline"),
  ]);
  return offersForCustomer(offers, { acceptOnline }).offers.flatMap((offer) =>
    offer.canAnswer
      ? [
          {
            title: offer.title || `Angebot ${offer.number ?? ""}`.trim(),
            ...approvalState(
              link,
              offerRef(offer._id, offer.version),
              dbUserId
            ),
          },
        ]
      : []
  );
}

export async function openExtrasFor(
  submitId: string,
  link: StoredAssignment | null,
  { dbUserId }: { dbUserId: string }
) {
  if (!(await isFeatureOn("extraServices"))) return [];
  return (await readExtraServices(submitId))
    .filter(({ sharedAt, confirmed }) => sharedAt && !confirmed)
    .map((service) => approvalState(link, extraRef(service), dbUserId));
}

/** Did one person agree to something that still needs a second one? */
export async function waitsForSecond(
  submitId: string,
  link: StoredAssignment
): Promise<boolean> {
  if (!link.approvals?.length) return false;
  const nobody = { dbUserId: "" };
  const open = await Promise.all([
    openOffersFor(submitId, link, nobody),
    openExtrasFor(submitId, link, nobody),
  ]);
  return open.flat().some(({ needsSecond }) => needsSecond);
}
