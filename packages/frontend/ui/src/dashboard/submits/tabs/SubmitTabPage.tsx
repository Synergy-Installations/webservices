"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { FeatureGate } from "../../platform/FeatureGate";
import { SubmitPage } from "../detail/SubmitPage";
import { useSubmitPage } from "../detail/useSubmitPage";
import type { SubmitTabKey } from "./activeSubmitTab";
import { submitTab } from "./submitTabs";

/**
 * The page of a tab that belongs to a function: header, tabs and the content,
 * by the same rule that shows the tab (submitTabs.ts).
 */
export const SubmitTabPage = ({
  submitId,
  tab,
  children,
}: {
  submitId: string;
  tab: SubmitTabKey;
  children: React.ReactNode;
}) => {
  const { canSeePrices } = useAccess();
  const { isOn } = useFeatures();
  const { isCustomer, isOnTeam, isLoading } = useSubmitPage(submitId);
  const { features = [], allowed } = submitTab(tab);
  return (
    <SubmitPage submitId={submitId}>
      {!isLoading && (
        <FeatureGate
          feature={features}
          allowed={
            !allowed || allowed({ canSeePrices, isCustomer, isOnTeam }, isOn)
          }
        >
          {children}
        </FeatureGate>
      )}
    </SubmitPage>
  );
};

export default SubmitTabPage;
