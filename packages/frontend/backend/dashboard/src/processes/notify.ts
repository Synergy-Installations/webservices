/** An „Ablauf“ needs somebody: to say yes, or to have a look. Server only. */
import { notifyPeople } from "../builder/notifyPeople";
import { memberAddress } from "../builder/ruleActions";
import { officeAddress } from "../closing/officeAddress";
import { officeOf } from "../daily/noticeReceiver";
import { tell } from "../daily/notify";
import { backgroundOrigin } from "../platform/companyIdentity";
import type { StoredRun } from "./runStore";

/** Opens the project with this run, or the page of all of them. */
export const runPath = (run: Pick<StoredRun, "_id" | "submitId">): string =>
  run.submitId
    ? `/dashboard/submits/${String(run.submitId)}?ablauf=${String(run._id)}`
    : `/dashboard/einstellungen/ablaeufe?ablauf=${String(run._id)}`;

/**
 * One person, or "" for the office: then its mailbox gets it, too. Never
 * throws: the run stands still already and is seen on the page.
 */
export async function tellAboutRun(
  run: Pick<StoredRun, "_id" | "submitId" | "name">,
  text: string,
  personId = ""
): Promise<void> {
  try {
    const submitId = run.submitId ? String(run.submitId) : null;
    const path = runPath(run);
    const mailNow = await tell({
      to: personId ? [personId] : await officeOf(submitId),
      notices: [
        {
          occasion: "process",
          text,
          path,
          submitId,
          key: `process:${String(run._id)}`,
        },
      ],
    });
    if (personId && !mailNow.has(personId)) return;
    const address = personId
      ? await memberAddress(personId)
      : await officeAddress();
    if (!address) return;
    await notifyPeople({
      addresses: [address],
      text,
      url: `${(await backgroundOrigin()).replace(/\/+$/, "")}/at-AT${path}`,
      from: `Ablauf „${run.name}“`,
    });
  } catch (error) {
    console.error("PROCESS_NOT_TOLD", String(run._id), error);
  }
}
