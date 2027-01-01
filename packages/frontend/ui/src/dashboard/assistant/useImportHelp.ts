import { useCallback } from "react";
import { useWorkOnImportMutation } from "@com.synergy/frontend-backend-dashboard/api/imports";
import type { ProposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { isWorking } from "@com.synergy/frontend-backend-dashboard/dataImport/run";

/** Of a card that takes an import over or back; null for all others. */
export const importOfCard = ({
  method,
  path,
}: Pick<ProposalAction, "method" | "path">): string | null =>
  method === "POST"
    ? (/\/imports\/([0-9a-f]{24})(?:\/undo)?$/.exec(path)?.[1] ?? null)
    : null;

/** A very long list then goes on in the background, or on its own page. */
const ROUNDS = 60;
const PAUSE_MS = 1_500;

/** Helps an import along, as its own page does while it is open. */
export function useImportHelp() {
  const [work] = useWorkOnImportMutation();
  return useCallback(
    async (id: string): Promise<void> => {
      for (let round = 0; round < ROUNDS; round++) {
        const state = (await work(id)).data?.data.state;
        if (!state || !isWorking(state)) return;
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
    },
    [work]
  );
}
