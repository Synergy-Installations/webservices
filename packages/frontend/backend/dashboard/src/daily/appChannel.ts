/**
 * The way to the app on the phone (push/). Whom and when is decided before,
 * in notify.ts. Server only.
 */
import { languageOfUser } from "../helper/api/email/mailLanguage";
import { inLanguage } from "../language/languages";
import { wordsIn } from "../language/serverLanguage";
import { withCompany } from "../platform/companyLink";
import { currentCompanyId } from "../platform/companyContext";
import { noticeOf } from "../push/notice";
import { mayPush, sendPush } from "../push/sendPush";
import type { Channel } from "./deliver";

/**
 * One notification, also for several of the same: the newest. In the language
 * of the person, like a mail.
 */
export const appChannel: Channel = async ({ userId, notices: [first] }) => {
  if (!first || !(await mayPush())) return;
  const { title, body, link } = noticeOf(
    first.phone ?? first.occasion,
    // Whoever belongs to several companies may be working in another one.
    withCompany(first.path, currentCompanyId())
  );
  const language = await languageOfUser(userId);
  const t = wordsIn(language);
  await sendPush([userId], {
    title: t(title),
    body: t(body),
    link: inLanguage(link, language),
  });
};
