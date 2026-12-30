"use client";
import { MessageSquare } from "lucide-react";
import { EmptyState } from "../shared/page/EmptyState";
import ChatsListSidecar from "./layout/ChatsListSidecar";

/* eslint-disable-next-line */
export interface StepsSubmitProps {
  params: { id: string };
}

export interface IsUpdateSubmitLoadingState {
  assets?: boolean;
  membersRights?: boolean;
}

export const ChatsSubmit = ({ params }: StepsSubmitProps) => (
  <ChatsListSidecar params={params}>
    <div className="flex flex-1 items-center justify-center bg-gray-50">
      <EmptyState icon={MessageSquare} title="Keine Unterhaltung geöffnet">
        Wählen Sie links eine Unterhaltung aus oder legen Sie eine neue an.
      </EmptyState>
    </div>
  </ChatsListSidecar>
);

export default ChatsSubmit;
