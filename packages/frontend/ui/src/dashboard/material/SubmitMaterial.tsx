"use client";

import { Boxes } from "lucide-react";
import { EmptyState } from "../shared/page/EmptyState";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";

/** Tab „Material“ of an Anfrage. */
export const SubmitMaterial = ({
  params: { id },
}: {
  params: { id: string };
}) => (
  <SubmitTabPage submitId={id} tab="material">
    <EmptyState icon={Boxes} title="Noch kein Material">
      Hier steht später, was für dieses Projekt gebraucht wird.
    </EmptyState>
  </SubmitTabPage>
);

export default SubmitMaterial;
