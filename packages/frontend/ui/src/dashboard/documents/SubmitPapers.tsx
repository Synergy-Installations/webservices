"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { ClipboardList } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "../shared/page/EmptyState";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";
import { AcceptanceCard, CustomerSigned } from "./AcceptanceCard";
import { CustomerHandover, HandoverCard } from "./HandoverCard";
import { PapersCard } from "./PapersCard";
import { useT } from "../shared/language/useT";

const Papers = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { role } = useSubmitPage(submitId);
  const [openId, setOpenId] = useState<string | null>(null);
  const [isSigning, setIsSigning] = useState(false);

  if (role === "customer") {
    return (
      <div className="space-y-4">
        {isOn("signatures") && (
          <CustomerSigned
            submitId={submitId}
            isAlone={!isOn("handoverFolder")}
          />
        )}
        {isOn("handoverFolder") && <CustomerHandover submitId={submitId} />}
      </div>
    );
  }
  if (role === "crew" && !isOn("workDocuments") && !isOn("signatures")) {
    return (
      <EmptyState icon={ClipboardList} title={t("Noch keine Unterlagen")}>
        {t("Unterlagen für die Baustelle sind gerade ausgeschaltet.")}
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      {isOn("workDocuments") && !isSigning && (
        <PapersCard submitId={submitId} openId={openId} onOpen={setOpenId} />
      )}
      {isOn("signatures") && !openId && (
        <AcceptanceCard
          submitId={submitId}
          isOpen={isSigning}
          onOpen={setIsSigning}
        />
      )}
      {isOn("handoverFolder") && role === "office" && !openId && !isSigning && (
        <HandoverCard submitId={submitId} />
      )}
    </div>
  );
};

/**
 * Tab „Unterlagen“: papers for the site, the Abnahmeprotokoll and the
 * Abschlussmappe. Customers have the folder and what they signed, Monteure
 * everything but the folder.
 */
export const SubmitPapers = ({
  params: { id },
}: {
  params: { id: string };
}) => (
  <SubmitTabPage submitId={id} tab="papers">
    <Papers submitId={id} />
  </SubmitTabPage>
);

export default SubmitPapers;
