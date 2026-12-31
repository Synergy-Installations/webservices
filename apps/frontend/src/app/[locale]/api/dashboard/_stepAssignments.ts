import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import type { MemberAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import {
  personLabel,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  addedMemberIds,
  dashboardLinks,
} from "@com.synergy/frontend-backend-dashboard/participants";
import { noticeOf } from "@com.synergy/frontend-backend-dashboard/push/notice";
import { sendPush } from "@com.synergy/frontend-backend-dashboard/push/sendPush";
import { buildStepAssignmentMail } from "@com.synergy/frontend-backend-dashboard/stepAssignmentMail";
import { sendDashboardMail } from "@com.synergy/frontend-backend-dashboard/sendDashboardMail";
import { toObjectIdString } from "@com.synergy/frontend-backend-dashboard/submitInput";

interface NamedUser {
  _id: unknown;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
  createdUserAuthId?: string | null;
}

/**
 * Mail (and a notification on the phone) to everyone newly added to a step
 * ("Sie wurden dem Schritt … zugewiesen"), with a link to the step — for people without an account
 * to the registration first. Not to who added them. Runs after the change
 * is stored and never fails the request: errors go to the server log.
 */
export async function sendStepAssignmentMails(input: {
  origin: string;
  locale: string;
  submitId: string;
  stepId: string;
  before: MemberAccessShape[] | null | undefined;
  after: MemberAccessShape[] | null | undefined;
  assignedByDbUserId: string | null | undefined;
}): Promise<void> {
  try {
    const ids = addedMemberIds(
      input.before,
      input.after,
      input.assignedByDbUserId
    );
    if (!ids.length) return;
    const phones = sendPush(
      ids,
      noticeOf(
        "stepAssigned",
        `/submits/${input.submitId}/steps/${input.stepId}/general`
      )
    );

    const assignerId = toObjectIdString(input.assignedByDbUserId);
    const [users, step, submit, assigner] = await Promise.all([
      User.find(
        { _id: { $in: ids } },
        "firstName lastName emailAddress createdUserAuthId"
      ).lean<NamedUser[]>(),
      Step.findById(input.stepId, "title").lean<{ title?: string | null }>(),
      Submit.findById(input.submitId, SUBMIT_HEADING_FIELDS).lean<{
        title?: string | null;
        data?: unknown;
        manual?: unknown;
      }>(),
      assignerId
        ? User.findById(
            assignerId,
            "firstName lastName emailAddress"
          ).lean<NamedUser>()
        : null,
    ]);
    if (!step || !submit) return;

    const links = dashboardLinks(input);
    const stepUrl = links.stepUrl(input.stepId);
    for (const user of users) {
      if (!user.emailAddress) continue;
      const id = String(user._id);
      const rights =
        (input.after ?? []).find(
          (member) => toObjectIdString(member.userUid) === id
        )?.rights ?? [];
      const hasAccount = !!user.createdUserAuthId;
      const mail = buildStepAssignmentMail({
        stepTitle: step.title ?? "",
        projectName: submitHeading(submit),
        assignerName: personLabel(assigner),
        assigneeName: [user.firstName, user.lastName]
          .filter((part) => part && part.trim())
          .join(" "),
        rights,
        actionUrl: hasAccount ? stepUrl : links.signUpUrl(stepUrl),
        hasAccount,
      });
      try {
        await sendDashboardMail(user.emailAddress, mail);
      } catch (error) {
        console.error("STEP_ASSIGNMENT_MAIL_FAILED", error);
      }
    }
    await phones;
  } catch (error) {
    console.error("STEP_ASSIGNMENT_MAILS_FAILED", error);
  }
}
