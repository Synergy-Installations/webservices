import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  AccessContext,
  canCreateProjects,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  addMemberRights,
  DEFAULT_MEMBER_RIGHTS,
  invitationLimitMessage,
  personLabel,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  buildManualEntry,
  firstManualSubmitError,
  MANUAL_CREATOR_RIGHTS,
  ManualInvitationResult,
  ManualSubmitCreated,
  ManualSubmitInput,
  NO_CREATE_RIGHT,
  parseManualSubmitInput,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import { json, requireUser } from "../../_auth";
import { createSubmit } from "../../_createSubmit";
import { refuseWithoutRoom } from "../../_limits";
import { failed, forbidden, readJsonBody } from "../../_submitWrite";
import {
  checkLimitsFor,
  clerkTimeLimit,
  resolveInvitee,
  sendInvitation,
} from "../../_invitations";
import { companyRoute } from "../../_company";
import { changeMembers } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";

type Params = { params: { locale?: string } };

/**
 * A new Anfrage entered by hand in the dashboard (WhatsApp, e-mail, phone,
 * in person): admins and "Projekte anlegen" only. What the office typed goes
 * into `submit.manual`; the e-mail address, if any, into `emailAddress`
 * like in the funnel. Whoever enters it takes part with all rights
 * (MANUAL_CREATOR_RIGHTS), so they can open it and invite people, and so
 * do the company it goes to and the customer (defaultMembers). It gets
 * the steps of the templates that fit the chosen services. With
 * "Kunden einladen" the customer gets an invitation like at „Personen“;
 * without it no mail goes out. Answers 201 with the new id; a problem with
 * the invitation does not undo the Anfrage, it comes back as a message.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!canCreateProjects(ctx)) return forbidden(NO_CREATE_RIGHT);

  const parsed = parseManualSubmitInput(await readJsonBody(req));
  if ("errors" in parsed) {
    return json(
      {
        success: false,
        error: firstManualSubmitError(parsed.errors),
        fields: parsed.errors,
      },
      400
    );
  }
  const input = parsed.value;

  try {
    await dbConnect();
    const full = await refuseWithoutRoom("projects");
    if (full) return full;
    const now = new Date();
    const creator = await User.findById(
      ctx.dbUserId,
      "firstName lastName emailAddress"
    ).lean<{
      firstName?: string | null;
      lastName?: string | null;
      emailAddress?: string | null;
    }>();

    // The creator, the company it goes to (SYNERGIE Montagen) and, with an
    // e-mail address, the customer take part, and it gets the steps that
    // fit (_createSubmit). No mail goes out for that; only "Kunden
    // einladen" sends one (below).
    const manual = buildManualEntry(input, {
      userId: ctx.userId,
      dbUserId: ctx.dbUserId,
      name: personLabel(creator),
    });
    const { _id: submitId, document: created } = await createSubmit({
      source: "manual",
      data: input.data,
      emailAddress: input.email,
      title: input.title,
      manual,
      // „Leistungen“; `services` above are the components of the website.
      ...(input.serviceKeys ? { serviceKeys: input.serviceKeys } : {}),
      creator: { ctx, rights: MANUAL_CREATOR_RIGHTS },
      person: {
        firstName: input.firstName || null,
        lastName: input.lastName || null,
        phoneNumber: input.phone || null,
      },
    });

    const invitation =
      input.inviteCustomer && input.email
        ? await inviteCustomer({
            req,
            locale: params.locale,
            ctx,
            submit: created.toObject({ flattenMaps: true }),
            input,
            now,
          })
        : null;

    const data: ManualSubmitCreated = { _id: submitId, invitation };
    return json({ success: true, data }, 201);
  } catch (error) {
    return failed(error);
  }
}

/**
 * The customer's invitation, like POST …/invitations: membership with the
 * default rights first, then the mail (sign-up link, or a notice if they
 * have an account). Never throws: the Anfrage exists either way.
 */
async function inviteCustomer(args: {
  req: NextRequest;
  locale: string | undefined;
  ctx: AccessContext;
  submit: {
    _id: unknown;
    title?: string | null;
    data?: unknown;
    manual?: unknown;
    members?: Parameters<typeof addMemberRights>[0];
  };
  input: ManualSubmitInput;
  now: Date;
}): Promise<ManualInvitationResult> {
  const { req, locale, ctx, submit, input, now } = args;
  const submitId = String(submit._id);
  const email = input.email;
  try {
    const limit = await checkLimitsFor(submitId, email, now);
    if (!limit.ok) {
      return {
        status: "limited",
        mailSent: false,
        message: `Keine Einladung gesendet: ${invitationLimitMessage(limit)}`,
      };
    }

    const within = clerkTimeLimit();
    const { user, userAuthId } = await resolveInvitee(
      {
        emailAddress: email,
        firstName: input.firstName || null,
        lastName: input.lastName || null,
      },
      within
    );
    const rights = [...DEFAULT_MEMBER_RIGHTS];
    await changeMembers(
      submitId,
      (members) =>
        addMemberRights(
          members,
          { userUid: String(user._id), userAuthId, rights },
          now
        ),
      ctx
    );

    const kind = userAuthId ? "added" : "invite";
    const { mailSent } = await sendInvitation({
      req,
      locale,
      ctx,
      submit,
      user,
      emailAddress: email,
      kind,
      rights,
      now,
      within,
    });
    return {
      status: kind === "invite" ? "invited" : "added",
      mailSent,
      message: mailSent
        ? kind === "invite"
          ? `Einladung an ${email} gesendet.`
          : `${email} hat schon ein Konto, ist jetzt Mitglied und wurde per E-Mail informiert.`
        : `${email} ist eingetragen, aber die E-Mail ging nicht hinaus. Bitte später bei „Personen“ „Einladung erneut senden“ drücken.`,
    };
  } catch (error) {
    console.error("MANUAL_SUBMIT_INVITATION_FAILED", submitId, error);
    return {
      status: "failed",
      mailSent: false,
      message:
        "Die Einladung hat nicht geklappt. Bitte bei „Personen“ noch einmal einladen.",
    };
  }
}

export const POST = companyRoute(handlePost);
