"use client";

import { useState } from "react";
import { useGetClosingQuery } from "@com.synergy/frontend-backend-dashboard/api/closing";
import { useGetInvoicesQuery } from "@com.synergy/frontend-backend-dashboard/api/invoice";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { QueryState } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { SubmitPage } from "../submits/detail/SubmitPage";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { ClosingCard } from "./ClosingCard";
import { ComparisonCard } from "./ComparisonCard";
import { InvoiceDetail } from "./InvoiceDetail";
import { InvoicesCard } from "./InvoicesCard";
import { PostCalculationCard } from "./PostCalculationCard";

const Closing = ({ submitId }: { submitId: string }) => {
  const query = useGetClosingQuery(submitId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const closing = query.data?.data;
  const withInvoices = useFeatures().isOn("invoiceDrafts") && !!closing?.prices;
  const invoicesQuery = useGetInvoicesQuery(submitId, { skip: !withInvoices });
  const invoices = withInvoices ? invoicesQuery.data?.data : undefined;
  const [openId, setOpenId] = useState<string | null>(null);
  if (!closing) {
    return (
      <QueryState query={query} failed="Das konnte nicht geladen werden." />
    );
  }
  const { prices } = closing;
  const open = invoices?.invoices.find(({ _id }) => _id === openId);
  if (open && invoices) {
    return (
      <InvoiceDetail
        key={open._id}
        submitId={submitId}
        invoice={open}
        data={invoices}
        isClosed={closing.isClosed}
        onOpen={setOpenId}
        onClose={() => setOpenId(null)}
      />
    );
  }
  return (
    <div className="space-y-4">
      <ClosingCard submitId={submitId} closing={closing} />
      {prices && <ComparisonCard submitId={submitId} prices={prices} />}
      {prices?.calculation && (
        <PostCalculationCard calculation={prices.calculation} />
      )}
      {prices &&
        withInvoices &&
        (invoices ? (
          <InvoicesCard
            submitId={submitId}
            data={invoices}
            undecided={prices.totals.undecided}
            onOpen={setOpenId}
          />
        ) : (
          <QueryState
            query={invoicesQuery}
            failed="Die Rechnungen konnten nicht geladen werden."
          />
        ))}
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
