"use client";

import { ReceiptText } from "lucide-react";
import { EmptyState } from "../shared/page/EmptyState";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";

/** Tab „Angebot“ of an Anfrage. */
export const SubmitOffer = ({ params: { id } }: { params: { id: string } }) => (
  <SubmitTabPage submitId={id} tab="offer">
    <EmptyState icon={ReceiptText} title="Noch kein Angebot">
      Hier steht später das Angebot zu dieser Anfrage.
    </EmptyState>
  </SubmitTabPage>
);

export default SubmitOffer;
