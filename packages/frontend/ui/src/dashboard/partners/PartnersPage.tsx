"use client";

import { Handshake } from "lucide-react";
import { FeatureGate } from "../platform/FeatureGate";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";

/** „Partner & Preise“: dealers and subcontractors with their prices. */
export const PartnersPage = () => (
  <PageShell title="Partner & Preise">
    <FeatureGate feature="dealers" allowed={(access) => access.canManageOffers}>
      <EmptyState icon={Handshake} title="Noch keine Partner">
        Hier stehen später Händler und Subfirmen mit ihren Preisen.
      </EmptyState>
    </FeatureGate>
  </PageShell>
);

export default PartnersPage;
