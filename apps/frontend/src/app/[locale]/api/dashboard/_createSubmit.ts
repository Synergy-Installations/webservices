import type {
  AccessContext,
  MemberAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  buildNewSubmit,
  companyStepMembers,
  type NewSubmitInput,
} from "@com.synergy/frontend-backend-dashboard/newSubmit";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import { recordAudit } from "./_audit";
import { type CustomerPerson, resolveDefaultMembers } from "./_defaultMembers";
import { autoApplyStepTemplates } from "./_stepTemplates";
import { creatorAsMember } from "./_submitWrite";

/**
 * Saves a new Anfrage — the one way for every source (the Funnel, the
 * PV-Konfigurator, „Neue Anfrage“ in the dashboard), so all of them get the
 * same people and steps:
 *
 * 1. the company it goes to and the customer (by e-mail) as members, and
 *    whoever entered it by hand with `creator.rights`;
 * 2. `source`, so the dashboard knows how to show it;
 * 3. an entry in the Änderungsprotokoll when a login (`creator`) made it;
 * 4. the steps of the templates that fit, as a proposal (never fails);
 * 5. the event „Neue Anfrage“ (never fails).
 *
 * The caller checks its input first, connects to the database and sends
 * its own mails afterwards. Throws only if the Anfrage itself is not saved.
 */
export async function createSubmit(
  input: NewSubmitInput & {
    creator?: { ctx: AccessContext; rights: readonly string[] } | null;
    /** Name and phone as typed; only stored with a new user. */
    person?: CustomerPerson;
  }
): Promise<{ _id: string; document: InstanceType<typeof Submit> }> {
  const { creator: by, person, ...content } = input;
  const now = new Date();
  const people = await resolveDefaultMembers({
    emailAddress: content.emailAddress,
    submit: { data: content.data },
    person,
  });
  const creator =
    by && by.ctx.dbUserId
      ? {
          userUid: by.ctx.dbUserId,
          userAuthId: by.ctx.userId,
          rights: by.rights,
        }
      : null;
  const record = buildNewSubmit(content, people, creator, now);

  const document = await Submit.create(record);
  const submitId = String(document._id);

  if (by) {
    await recordAudit(
      by.ctx,
      { entityType: "submit", entityId: submitId, submitId },
      "create",
      null,
      {
        members: record.members,
        ...(record.emailAddress ? { emailAddress: record.emailAddress } : {}),
      }
    );
  }

  await autoApplyStepTemplates({
    submit: { _id: submitId, data: record.data, manual: record.manual },
    // Whoever entered it, then the company (once, if that is the same user).
    members: [
      ...(by
        ? creatorAsMember(by.ctx, {
            members: record.members as MemberAccessShape[],
          })
        : []),
      ...companyStepMembers(people.companies, creator, now),
    ],
    actor: by?.ctx ?? null,
  });

  await emitEvent("submitCreated", {
    submitId,
    byUserId: by?.ctx.dbUserId || null,
    source: content.source,
  });

  return { _id: submitId, document };
}
