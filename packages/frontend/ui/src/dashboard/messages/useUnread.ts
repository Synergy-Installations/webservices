import { useGetUnreadMessagesQuery } from "@com.synergy/frontend-backend-dashboard/messageApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { UNREAD_POLL_MS, usePageVisible } from "./usePageVisible";

/**
 * How many messages the user has not read. One request for the whole
 * dashboard, shared by all who ask here; 0 while the function is off.
 */
export function useUnread() {
  const isOff = !useFeatures().isOn("unreadMessages");
  const { data } = useGetUnreadMessagesQuery(undefined, { skip: isOff });
  const counts = isOff ? undefined : data?.data;
  return {
    /** In all Anfragen together. */
    total: Object.values(counts ?? {}).reduce(
      (sum, { chats, steps }) => sum + chats + steps,
      0
    ),
    /** In the conversations of an Anfrage. */
    ofChats: (submitId: string) => counts?.[submitId]?.chats ?? 0,
    /** In the steps of an Anfrage. */
    ofSteps: (submitId: string) => counts?.[submitId]?.steps ?? 0,
    ofSubmit: (submitId: string) =>
      (counts?.[submitId]?.chats ?? 0) + (counts?.[submitId]?.steps ?? 0),
    /** In one conversation or step. */
    ofPlace: (submitId: string, placeId: string | undefined) =>
      (placeId && counts?.[submitId]?.places[placeId]) || 0,
  };
}

/** Keeps the numbers up to date; once per page is enough. */
export function useUnreadUpdates(): void {
  const isOff = !useFeatures().isOn("unreadMessages");
  const isVisible = usePageVisible(() => {
    // A query that is skipped cannot be asked again.
    if (!isOff) refetch();
  });
  const { refetch } = useGetUnreadMessagesQuery(undefined, {
    skip: isOff,
    pollingInterval: isVisible ? UNREAD_POLL_MS : 0,
    refetchOnMountOrArgChange: 10,
  });
}
