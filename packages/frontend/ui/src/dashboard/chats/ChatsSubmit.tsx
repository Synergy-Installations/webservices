"use client";
import { MessageSquare } from "lucide-react";
import { EmptyState } from "../shared/page/EmptyState";
import ChatsListSidecar from "./layout/ChatsListSidecar";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface StepsSubmitProps {
  params: { id: string };
}

export interface IsUpdateSubmitLoadingState {
  assets?: boolean;
  membersRights?: boolean;
}

export const ChatsSubmit = ({ params }: StepsSubmitProps) => {
  const t = useT();
  return (
    <ChatsListSidecar params={params}>
      <div className="flex flex-1 items-center justify-center bg-gray-50">
        <EmptyState
          icon={MessageSquare}
          title={t("Keine Unterhaltung geöffnet")}
        >
          {t(
            "Wählen Sie links eine Unterhaltung aus oder legen Sie eine neue an."
          )}
        </EmptyState>
      </div>
    </ChatsListSidecar>
  );
};

export default ChatsSubmit;
