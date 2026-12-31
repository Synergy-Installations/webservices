/** What ends when somebody no longer takes part. Server only. */
import { leaveAssistant } from "../assistant/dashboard/leaving";
import { hasAnyRight } from "../auth/access";
import { membersById } from "../platform/companyMembers";
import { dropNoticesOf } from "./noticeStore";
import { dropTasksOf } from "./taskStore";

/** They left the company of the frame. */
export async function leaveCompanyDaily(userId: string): Promise<void> {
  await dropTasksOf(userId);
  await dropNoticesOf(userId);
  await leaveAssistant(userId);
}

/**
 * They were taken off this Anfrage. Who reads every Anfrage anyway keeps
 * what is theirs.
 */
export async function leaveProjectDaily(
  userIds: readonly string[],
  submitId: string
): Promise<void> {
  const members = await membersById(userIds);
  for (const userId of userIds) {
    const rights = members.get(userId)?.accessRights;
    if (hasAnyRight(rights, ["all:*", "all:submits"])) continue;
    await dropTasksOf(userId, submitId);
    await dropNoticesOf(userId, submitId);
  }
}
