import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  type ChatList,
  listChats,
  type NamedEntry,
  talkedAbout,
} from "@com.synergy/frontend-backend-dashboard/assistant/pastChats";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { getClerkEmailAddresses } from "../_auth";
import { readableSubmitsFilter } from "../_readableSubmits";
import type { AssistantGate } from "./_open";

/**
 * Of these Anfragen the ones the person may read right now, with their
 * names: a conversation is closed to whoever is no longer let in.
 */
export async function readableNames(
  { ctx }: Pick<AssistantGate, "ctx">,
  submitIds: readonly string[]
): Promise<Map<string, string>> {
  if (!submitIds.length) return new Map();
  const filter = await readableSubmitsFilter(ctx, () =>
    getClerkEmailAddresses(ctx.userId)
  );
  const submits = await Submit.find(
    { _id: { $in: submitIds }, ...filter },
    SUBMIT_HEADING_FIELDS
  ).lean<({ _id: unknown } & Parameters<typeof submitHeading>[0])[]>();
  return new Map(
    submits.map((submit) => [String(submit._id), submitHeading(submit)])
  );
}

/** The own conversations here, for the page and for the assistant. */
export async function ownChats(
  gate: Pick<AssistantGate, "ctx" | "place">,
  options: { search?: string; before?: Date | null } = {}
): Promise<ChatList<NamedEntry>> {
  const { ownerId, submitId } = gate.place;
  const names = await readableNames(gate, await talkedAbout(ownerId));
  const { chats, next } = await listChats({
    ownerId,
    submitIds: Array.from(names.keys()),
    here: submitId,
    ...options,
  });
  return {
    chats: chats.map((chat) => ({
      ...chat,
      project: (chat.submitId && names.get(chat.submitId)) ?? null,
    })),
    next,
  };
}
