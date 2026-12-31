import { NextRequest } from "next/server";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Invitation from "@com.synergy/frontend-backend-dashboard/invitation";
import { relinkSubmit } from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  type AccessContext,
  canEditManualEntry,
  isSubmitOwner,
  type MemberAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { withDefaultMembers } from "@com.synergy/frontend-backend-dashboard/defaultMembers";
import {
  emailAddressRegex,
  normalizeEmailAddress,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  bookingContact,
  isSameEmail,
  withContactAnswers,
  withoutOldCustomer,
} from "@com.synergy/frontend-backend-dashboard/manualEdit";
import {
  buildManualEntry,
  firstManualSubmitError,
  type ManualSubmitEntry,
  type ManualSubmitInput,
  parseManualSubmitInput,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import { json } from "../../../_auth";
import { setWithAudit } from "../../../_audit";
import { resolveDefaultMembers } from "../../../_defaultMembers";
import { revokeClerkInvitation } from "../../../_invitations";
import { leaveSubmitContent, toObjectId } from "../../../_memberAccounts";
import { changeMembers } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { settleCustomerCompany } from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import {
  failed,
  forbidden,
  notFound,
  openSubmitForWrite,
  readJsonBody,
} from "../../../_submitWrite";
import { projectRoute } from "../../../_company";

interface StoredSubmit {
  title?: string;
  emailAddress?: string | null;
  members?: MemberAccessShape[];
  manual?: ManualSubmitEntry | null;
  data?: Record<string, unknown>;
}

/**
 * PUT: changes what the office typed in „Neue Anfrage“ (name, phone, address,
 * services, note, source) — admins and members with „Rechte zuteilen“, never
 * the customer. Who entered it and when stays, and so does what is not sent.
 *
 * `email` decides which customer sees the Anfrage, so only admins may send
 * it, together with `previousEmail`: the address they were asked about. The
 * old customer leaves the Anfrage, its steps, conversations and folders; the
 * new one takes part like in a new Anfrage. No mail goes out.
 */
async function handlePut(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;
  const { ctx, submitId } = gate;

  try {
    const isCustomer =
      !ctx.isAdmin &&
      (await isSubmitOwner(gate.submit, gate.getEmailAddresses));
    if (!canEditManualEntry(ctx, gate.submit, isCustomer)) {
      return forbidden(
        "Diese Angaben ändert das Büro. Schreiben Sie uns, wenn etwas nicht stimmt."
      );
    }
    const stored = await Submit.findById(
      submitId,
      "title emailAddress members manual data"
    ).lean<StoredSubmit>();
    if (!stored?.manual) return notFound();

    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    const before = normalizeEmailAddress(stored.emailAddress) ?? "";
    const sendsEmail = typeof body?.email === "string";
    const parsed = parseManualSubmitInput({
      // What is not sent stays as it is.
      ...stored.manual,
      ...body,
      // Changed elsewhere; a project name may stand in for a missing name.
      title: stored.title,
      email: sendsEmail ? body?.email : "",
      inviteCustomer: false,
      data: {},
    });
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
    const isNewCustomer = sendsEmail && !isSameEmail(input.email, before);
    if (isNewCustomer && !ctx.isAdmin) {
      return forbidden("Die E-Mail-Adresse ändern nur Admins.");
    }
    if (isNewCustomer && !isSameEmail(body?.previousEmail, before)) {
      return json(
        {
          success: false,
          error:
            "Die E-Mail-Adresse wurde inzwischen geändert. Bitte laden Sie die Seite neu.",
        },
        409
      );
    }

    const emailAddress = isNewCustomer
      ? input.email
      : (stored.emailAddress ?? "");
    const data = withContactAnswers(stored.data, {
      name: [input.firstName, input.lastName].filter(Boolean).join(" "),
      email: emailAddress,
      phone: input.phone,
      address: input.address,
    });
    const customer = isNewCustomer
      ? await changeCustomer({ ctx, submitId, stored, before, input })
      : null;
    if (isNewCustomer && !customer) return notFound();
    const update = {
      manual: buildManualEntry(input, stored.manual.createdBy),
      ...(data ? { data } : {}),
      ...(customer ? { emailAddress } : {}),
    };
    // The e-mail address goes into the change log.
    const isSaved = await setWithAudit(Submit, { _id: submitId }, update, ctx, {
      entityType: "submit",
      entityId: submitId,
      submitId,
    });
    if (!isSaved) return notFound();
    if (customer) await settleCustomerCompany(submitId, emailAddress, ctx);
    await relinkSubmit(submitId);

    await Booking.updateMany(
      { inquiryId: submitId, status: { $in: ["confirmed", "reserved"] } },
      {
        $set: {
          ...bookingContact({ ...stored, ...update, emailAddress }),
          updatedAt: new Date(),
        },
      }
    );
    return json({
      success: true,
      data: { oldCustomerStays: !!customer?.staysMember },
    });
  } catch (error) {
    return failed(error);
  }
}

/**
 * The new customer becomes a member in place of the old one. The old one
 * leaves the steps, conversations and folders first, and the address is saved
 * last: if something fails on the way, trying again completes it. Null if the
 * Anfrage is gone.
 */
async function changeCustomer(args: {
  ctx: AccessContext;
  submitId: string;
  stored: StoredSubmit;
  before: string;
  input: ManualSubmitInput;
}): Promise<{ staysMember: boolean } | null> {
  const { ctx, submitId, stored, before, input } = args;
  const oldUsers = before
    ? await User.find({ emailAddress: emailAddressRegex(before) }, "_id").lean<
        { _id: unknown }[]
      >()
    : [];
  const oldIds = oldUsers.map((user) => String(user._id));
  const { removedIds, staysMember } = withoutOldCustomer(
    stored.members,
    oldIds
  );
  const { customer } = input.email
    ? await resolveDefaultMembers({
        emailAddress: input.email,
        person: {
          firstName: input.firstName || null,
          lastName: input.lastName || null,
          phoneNumber: input.phone || null,
        },
      })
    : { customer: null };

  const now = new Date();
  const withNewCustomer = (members: MemberAccessShape[] | undefined) =>
    withDefaultMembers(
      withoutOldCustomer(members, oldIds).members,
      { customer, companies: [] },
      now
    );
  // Somebody with both addresses stays.
  const goneIds = removedIds.filter((id) => id !== customer?.userUid);
  if (goneIds.length) {
    await leaveSubmitContent(
      submitId,
      {
        emailAddress: input.email,
        // Also who was only in a step, conversation or folder.
        members: [
          ...(stored.members ?? []),
          ...goneIds.map((userUid) => ({ userUid })),
        ],
      },
      withNewCustomer(stored.members),
      ctx
    );
    await revokeInvitations(submitId, goneIds);
  }
  return (await changeMembers(submitId, withNewCustomer, ctx))
    ? { staysMember }
    : null;
}

/** Links that are still open must not lead into this Anfrage any more. */
async function revokeInvitations(
  submitId: string,
  userIds: string[]
): Promise<void> {
  const filter = {
    submitId: toObjectId(submitId),
    userUid: { $in: userIds.map(toObjectId) },
    status: "pending",
  };
  const open = await Invitation.find(filter, "clerkInvitationId").lean<
    { clerkInvitationId?: string | null }[]
  >();
  if (!open.length) return;
  await Invitation.updateMany(filter, { $set: { status: "revoked" } });
  await Promise.all(
    open.map(
      ({ clerkInvitationId }) =>
        clerkInvitationId && revokeClerkInvitation(clerkInvitationId)
    )
  );
}

export const PUT = projectRoute(handlePut);
