"use client";

import { useGetSubmitOffersQuery } from "@com.synergy/frontend-backend-dashboard/api/offer";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";
import { CustomerOffers } from "./CustomerOffers";
import { QueryState } from "./fields";
import { OfficeOffers } from "./OfficeOffers";
import { useT } from "../shared/language/useT";

/** Tab „Angebot“ of an Anfrage. */
export const SubmitOffer = ({ params: { id } }: { params: { id: string } }) => (
  <SubmitTabPage submitId={id} tab="offer">
    <OfferContent submitId={id} />
  </SubmitTabPage>
);

const OfferContent = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const query = useGetSubmitOffersQuery(
    { submitId },
    // A customer comes back to this page from a mail.
    { refetchOnMountOrArgChange: true }
  );
  const data = query.data?.data;
  if (!data) {
    return (
      <QueryState
        query={query}
        failed={t("Das Angebot konnte nicht geladen werden.")}
      />
    );
  }
  return data.view === "office" ? (
    <OfficeOffers submitId={submitId} data={data} />
  ) : (
    <CustomerOffers submitId={submitId} data={data} />
  );
};

export default SubmitOffer;
