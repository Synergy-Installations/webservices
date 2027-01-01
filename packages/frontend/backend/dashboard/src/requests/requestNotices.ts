/**
 * Who is told about requests: one notice and one mail for everything that is
 * asked for at once. Runs after it is saved and never fails the request.
 * Server only.
 */
import { officeOf } from "../daily/noticeReceiver";
import { announce, tell } from "../daily/notify";
import { officeAddress } from "../closing/officeAddress";
import { notifyPeople } from "../builder/notifyPeople";
import User from "../db/models/user";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { backgroundOrigin } from "../platform/companyIdentity";
import type { StoredRequest } from "./request";
import { requestMail } from "./requestMail";
import { type Asked, askedPeople, loadProject } from "./requestPeople";
import type { MailReason } from "./requestWords";

/** Opens the project and, in it, this request. */
export const requestPath = (submitId: string, requestId: string): string =>
  `/dashboard/submits/${submitId}?anforderung=${requestId}`;

/** For a mail. Whoever has no login yet gets to the login first. */
const addressOf = async (path: string): Promise<string> =>
  `${(await backgroundOrigin()).replace(/\/+$/, "")}/at-AT${path}`;

const named = ([first, ...others]: readonly Pick<StoredRequest, "title">[]) =>
  others.length ? `${first.title} und ${others.length} weitere` : first.title;

const NOTICES: Record<MailReason, (what: string) => string> = {
  asked: (what) => `Wir brauchen von Ihnen: ${what}`,
  again: (what) => `Bitte noch einmal: ${what}`,
  soon: (what) => `Bald fällig: ${what}`,
  late: (what) => `Fehlt noch: ${what}`,
};

export interface ToldCount {
  /** People with a login, and an address without one. */
  people: number;
  /** Asked of somebody who is not there yet, like a crew nobody has chosen. */
  unheard: number;
  mails: number;
  failed: number;
}
const NOBODY: ToldCount = { people: 0, unheard: 0, mails: 0, failed: 0 };
const sum = (a: ToldCount, b: ToldCount): ToldCount => ({
  people: a.people + b.people,
  unheard: a.unheard + b.unheard,
  mails: a.mails + b.mails,
  failed: a.failed + b.failed,
});

/** Requests of one project, of any kind; each group of people gets its own. */
export async function tellAsked(
  requests: readonly StoredRequest[],
  reason: MailReason
): Promise<ToldCount> {
  const groups = new Map<string, StoredRequest[]>();
  for (const request of requests) {
    const key = `${request.submitId}:${request.to}:${request.toUserId ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), request]);
  }
  let told = NOBODY;
  for (const group of Array.from(groups.values())) {
    try {
      told = sum(told, await tellGroup(group, reason));
    } catch (error) {
      console.error("REQUEST_NOT_TOLD", group[0].submitId, error);
      told = sum(told, { ...NOBODY, failed: 1 });
    }
  }
  return told;
}

async function tellGroup(
  requests: readonly StoredRequest[],
  reason: MailReason
): Promise<ToldCount> {
  const [first] = requests;
  const { submitId } = first;
  const project = await loadProject(submitId);
  if (!project) return NOBODY;
  const asked: Asked = await askedPeople(first, project);
  const path = requestPath(submitId, first._id);
  const mailNow = await tell({
    to: asked.userIds,
    notices: [
      {
        occasion: "request",
        text: NOTICES[reason](named(requests)),
        path,
        submitId,
        key: `request:${submitId}`,
      },
    ],
  });
  const users = mailNow.size
    ? await User.find(
        { _id: { $in: Array.from(mailNow) } },
        "emailAddress"
      ).lean<{ emailAddress?: string }[]>()
    : [];
  const addresses = [
    ...users.map(({ emailAddress }) => ({
      to: emailAddress?.trim() ?? "",
      hasAccount: true,
    })),
    { to: asked.emailAddress ?? "", hasAccount: false },
  ].filter(({ to }) => to);
  const url = await addressOf(path);
  const people = asked.userIds.length + (asked.emailAddress ? 1 : 0);
  const told = {
    people,
    unheard: people ? 0 : requests.length,
    mails: 0,
    failed: 0,
  };
  for (const { to, hasAccount } of addresses) {
    try {
      await sendDashboardMail(
        to,
        requestMail({
          items: requests.map(
            ({ title, hint, dueDate, isRequired, reason: why }) => ({
              title,
              hint,
              dueDate,
              isRequired,
              reason: why,
            })
          ),
          reason,
          url,
          hasAccount,
        })
      );
      told.mails++;
    } catch (error) {
      // It is in the Fehlerbericht.
      console.error("REQUEST_MAIL_FAILED", submitId, error);
      told.failed++;
    }
  }
  return told;
}

/**
 * Nobody is reminded any more: the office should ask. It gets a mail in any
 * case, because this is the end of what happens by itself.
 */
export async function tellGivenUp(
  submitId: string,
  requests: readonly StoredRequest[]
): Promise<void> {
  const text = `Keine Antwort nach allen Erinnerungen: ${named(requests)}`;
  const path = `/dashboard/submits/${submitId}`;
  await announce({
    to: await officeOf(submitId),
    notices: [
      {
        occasion: "requestAnswer",
        text,
        path,
        submitId,
        key: `requestGivenUp:${submitId}`,
      },
    ],
  });
  await notifyPeople({
    addresses: [await officeAddress()],
    text,
    url: await addressOf(path),
    from: "„Fehlendes anfordern“",
  });
}
