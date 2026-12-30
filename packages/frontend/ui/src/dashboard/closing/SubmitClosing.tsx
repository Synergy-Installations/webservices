"use client";

import { useGetClosingQuery } from "@com.synergy/frontend-backend-dashboard/api/closing";
import { QueryState } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { SubmitPage } from "../submits/detail/SubmitPage";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { ClosingCard } from "./ClosingCard";
import { ComparisonCard } from "./ComparisonCard";
import { PostCalculationCard } from "./PostCalculationCard";

const Closing = ({ submitId }: { submitId: string }) => {
  const query = useGetClosingQuery(submitId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const closing = query.data?.data;
  if (!closing) {
    return (
      <QueryState query={query} failed="Das konnte nicht geladen werden." />
    );
  }
  const { prices } = closing;
  return (
    <div className="space-y-4">
      <ClosingCard submitId={submitId} closing={closing} />
      {prices && <ComparisonCard submitId={submitId} prices={prices} />}
      {prices?.calculation && (
        <PostCalculationCard calculation={prices.calculation} />
      )}
    </div>
  );
};

/** „Abschluss“: what is missing, offer against work, and the invoice. */
export const SubmitClosing = ({
  params: { id },
}: {
  params: { id: string };
}) => {
  const { role, isLoading } = useSubmitPage(id);
  return (
    <SubmitPage submitId={id}>
      {!isLoading && (
        <FeatureGate feature="projectClosing" allowed={role === "office"}>
          <Closing submitId={id} />
        </FeatureGate>
      )}
    </SubmitPage>
  );
};

export default SubmitClosing;
