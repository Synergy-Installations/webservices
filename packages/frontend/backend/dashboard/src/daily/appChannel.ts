/**
 * The way to the app on the phone (push/). Whom and when is decided before,
 * in notify.ts. Server only.
 */
import { withCompany } from "../platform/companyLink";
import { currentCompanyId } from "../platform/companyContext";
import { noticeOf } from "../push/notice";
import { sendPush } from "../push/sendPush";
import type { Channel } from "./deliver";

/** One notification, also for several of the same: the newest. */
export const appChannel: Channel = async ({ userId, notices: [first] }) => {
  if (!first) return;
  await sendPush(
    [userId],
    noticeOf(
      first.phone ?? first.occasion,
      // Whoever belongs to several companies may be working in another one.
      withCompany(first.path, currentCompanyId())
    )
  );
};
