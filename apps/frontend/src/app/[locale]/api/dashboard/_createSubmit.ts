import type {
  AccessContext,
  MemberAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import type { DefaultMemberUser } from "@com.synergy/frontend-backend-dashboard/defaultMembers";
import {
  buildNewSubmit,
  companyStepMembers,
  type NewSubmitInput,
} from "@com.synergy/frontend-backend-dashboard/newSubmit";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import {
  servicesForNewSubmit,
  titleForNewSubmit,
} from "@com.synergy/frontend-backend-dashboard/services/ofNewSubmit";
import { loadServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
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
 * 2. `source`, so the dashboard knows how to show it, and its „Leistungen“;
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
    /** An own questionnaire can name its Vorlage; "" = the standard one. */
    template?: string;
    /** People of the company who take part besides the usual ones. */
    participants?: readonly DefaultMemberUser[];
    /** „Leistungen“ the office chose; missing: what the source is about. */
    serviceKeys?: readonly string[];
  }
): Promise<{ _id: string; document: InstanceType<typeof Submit> }> {
  const {
    creator: by,
    person,
    template,
    participants,
    serviceKeys,
    ...content
  } = input;
  const now = new Date();
  // None while „Leistungen“ is switched off: then it is as it always was.
  const offered = await loadServices();
  const services = servicesForNewSubmit({ ...content, serviceKeys }, offered);
  const usual = await resolveDefaultMembers({
    emailAddress: content.emailAddress,
    submit: { data: content.data },
    person,
  });
  const people = {
    ...usual,
    companies: [
      ...usual.companies,
      ...(participants ?? []).filter(
        ({ userUid }) =>
          !usual.companies.some((user) => user.userUid === userUid)
      ),
    ],
  };
  const creator =
    by && by.ctx.dbUserId
      ? {
          userUid: by.ctx.dbUserId,
          userAuthId: by.ctx.userId,
          rights: by.rights,
        }
      : null;
  const title = titleForNewSubmit(content, services);
  const record = buildNewSubmit(
    { ...content, title, services },
    people,
    creator,
    now
  );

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
    template,
    services: offered.filter((service) =>
      services.some(({ key }) => key === service.key)
    ),
  });

  await emitEvent("submitCreated", {
    submitId,
    byUserId: by?.ctx.dbUserId || null,
    source: content.source,
  });

  return { _id: submitId, document };
}
