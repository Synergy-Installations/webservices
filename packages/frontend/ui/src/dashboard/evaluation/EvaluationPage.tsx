"use client";

import { BarChart3 } from "lucide-react";
import { FeatureGate } from "../platform/FeatureGate";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";

/** „Auswertung“: how the projects are going, in numbers. */
export const EvaluationPage = () => (
  <PageShell title="Auswertung">
    <FeatureGate
      feature="evaluation"
      allowed={(access) => access.canManageOffers}
    >
      <EmptyState icon={BarChart3} title="Noch keine Zahlen">
        Hier steht später, wie die Projekte laufen.
      </EmptyState>
    </FeatureGate>
  </PageShell>
);

export default EvaluationPage;
