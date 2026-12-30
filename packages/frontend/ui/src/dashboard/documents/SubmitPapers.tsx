"use client";

import { ClipboardList } from "lucide-react";
import { EmptyState } from "../shared/page/EmptyState";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";

/** Tab „Unterlagen“ of an Anfrage. */
export const SubmitPapers = ({
  params: { id },
}: {
  params: { id: string };
}) => (
  <SubmitTabPage submitId={id} tab="papers">
    <EmptyState icon={ClipboardList} title="Noch keine Unterlagen">
      Hier stehen später die Unterlagen für die Baustelle und zum Abschluss.
    </EmptyState>
  </SubmitTabPage>
);

export default SubmitPapers;
