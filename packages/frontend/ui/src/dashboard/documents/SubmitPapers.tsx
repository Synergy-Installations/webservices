"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { ClipboardList } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "../shared/page/EmptyState";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";
import { CustomerHandover, HandoverCard } from "./HandoverCard";
import { PapersCard } from "./PapersCard";

const Papers = ({ submitId }: { submitId: string }) => {
  const { isOn } = useFeatures();
  const { role } = useSubmitPage(submitId);
  const [openId, setOpenId] = useState<string | null>(null);

  if (role === "customer") return <CustomerHandover submitId={submitId} />;
  if (role === "crew" && !isOn("workDocuments")) {
    return (
      <EmptyState icon={ClipboardList} title="Noch keine Unterlagen">
        Unterlagen für die Baustelle sind gerade ausgeschaltet.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      {isOn("workDocuments") && (
        <PapersCard submitId={submitId} openId={openId} onOpen={setOpenId} />
      )}
      {isOn("handoverFolder") && role === "office" && !openId && (
        <HandoverCard submitId={submitId} />
      )}
    </div>
  );
};

/**
 * Tab „Unterlagen“: papers for the site and the Abschlussmappe. Customers
 * only have the folder, Monteure only the papers.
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
