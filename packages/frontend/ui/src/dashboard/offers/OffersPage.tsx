"use client";

import { ReceiptText } from "lucide-react";
import { FeatureGate } from "../platform/FeatureGate";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";

/** „Angebote“: all open offers. */
export const OffersPage = () => (
  <PageShell title="Angebote">
    <FeatureGate feature="offers" allowed={(access) => access.canSeePrices}>
      <EmptyState icon={ReceiptText} title="Noch keine Angebote">
        Hier stehen später alle offenen Angebote.
      </EmptyState>
    </FeatureGate>
  </PageShell>
);

export default OffersPage;
