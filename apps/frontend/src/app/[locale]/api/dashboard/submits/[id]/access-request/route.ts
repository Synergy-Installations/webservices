import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import AccessRequest from "@com.synergy/frontend-backend-dashboard/accessRequest";
import {
  canReadSubmit,
  MemberAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  accessRequestRefusal,
  checkAccessRequest,
  OwnAccessRequestResponse,
  ownAccessRequestView,
  parseAccessRequestInput,
  StoredAccessRequest,
} from "@com.synergy/frontend-backend-dashboard/accessRequests";
import { SUBMIT_HEADING_FIELDS } from "@com.synergy/frontend-backend-dashboard/invitations";
import { getClerkEmailAddresses, json, requireUser } from "../../../_auth";
import { failed, notFound, readJsonBody } from "../../../_submitWrite";
import { toObjectId } from "../../../_memberAccounts";
import {
  isDuplicateKeyError,
  notifyDeciders,
  personName,
} from "../../../_accessRequests";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string; locale?: string } };

type SubmitForRequest = {
  _id: unknown;
  title?: string | null;
  data?: unknown;
  manual?: unknown;
  emailAddress?: string;
  members?: MemberAccessShape[];
};

const REQUEST_FIELDS = "status requestedAt decidedAt";

/**
 * "Zugriff beantragen" for a project the logged-in user may not open. GET
 * tells whether they have access already and how their last request
 * stands; nothing about the project itself (not even its name) until they
 * are let in.
 */
async function handleGet(req: NextRequest, { params }: Params) {
  const { id: submitId } = params;
  if (!isValidObjectId(submitId)) return notFound();
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  try {
    await dbConnect();
    const submit = await Submit.findById(
      submitId,
      "emailAddress members"
    ).lean<SubmitForRequest>();
    if (!submit) return notFound();

    const hasAccess = await canReadSubmit(ctx, submit, () =>
      getClerkEmailAddresses(ctx.userId)
    );
    const existing = hasAccess
      ? null
      : await AccessRequest.findOne(
          {
            submitId: toObjectId(submitId),
            userUid: toObjectId(ctx.dbUserId),
          },
          REQUEST_FIELDS
        ).lean<StoredAccessRequest>();
    const data: OwnAccessRequestResponse = {
      hasAccess,
      ...ownAccessRequestView(existing, new Date()),
    };
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}

/**
 * Ask for access: `{ message? }`. One open request per person and project,
 * a day's wait after a "no", at most 10 open requests per person. Everyone
 * who hands out rights in the project gets a mail and decides on the
 * dashboard overview.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const { id: submitId } = params;
  if (!isValidObjectId(submitId)) return notFound();
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  const { message } = parseAccessRequestInput(await readJsonBody(req));

  try {
    await dbConnect();
    const submit = await Submit.findById(
      submitId,
      `${SUBMIT_HEADING_FIELDS} emailAddress members`
    ).lean<SubmitForRequest>();
    if (!submit) return notFound();

    let verified: Promise<string[]> | null = null;
    const getEmailAddresses = () =>
      (verified ??= getClerkEmailAddresses(ctx.userId));
    if (await canReadSubmit(ctx, submit, getEmailAddresses)) {
      return json(
        {
          success: false,
          error: "Sie haben schon Zugriff auf dieses Projekt.",
        },
        409
      );
    }

    // Whoever decides must know who asks: a confirmed address only, the
    // one of the user's profile if it is confirmed.
    const user = await User.findById(
      ctx.dbUserId,
      "firstName lastName emailAddress"
    ).lean<{
      firstName?: string | null;
      lastName?: string | null;
      emailAddress?: string | null;
    }>();
    const addresses = (await getEmailAddresses()).map((address) =>
      address.trim().toLowerCase()
    );
    const profileAddress = (user?.emailAddress ?? "").trim().toLowerCase();
    const emailAddress = addresses.includes(profileAddress)
      ? profileAddress
      : addresses[0];
    if (!emailAddress) {
      return json(
        {
          success: false,
          error:
            "Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse in Ihrem Konto.",
        },
        403
      );
    }

    const now = new Date();
    const userUid = toObjectId(ctx.dbUserId);
    const [existing, openRequests] = await Promise.all([
      AccessRequest.findOne(
        { submitId: toObjectId(submitId), userUid },
        `_id ${REQUEST_FIELDS}`
      ).lean<StoredAccessRequest & { _id: unknown }>(),
      AccessRequest.countDocuments({ userUid, status: "pending" }),
    ]);
    const check = checkAccessRequest({ existing, openRequests, now });
    if (!check.ok) {
      return json(
        { success: false, error: accessRequestRefusal(check, now) },
        check.reason === "pending" ? 409 : 429
      );
    }

    const fields = {
      status: "pending",
      userAuthId: ctx.userId,
      emailAddress,
      message,
      requestedAt: now,
      rights: [],
      decidedAt: null,
      decidedBy: null,
      notified: 0,
    };
    let request: { _id: unknown } | null = null;
    try {
      request = existing
        ? // Only if nobody changed it meanwhile (two clicks at once).
          await AccessRequest.findOneAndUpdate(
            { _id: existing._id, status: existing.status },
            { $set: fields },
            { new: true, runValidators: true }
          ).lean<{ _id: unknown }>()
        : await AccessRequest.create({
            submitId: toObjectId(submitId),
            userUid,
            ...fields,
          });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
    if (!request) {
      return json(
        {
          success: false,
          error: accessRequestRefusal({ ok: false, reason: "pending" }, now),
        },
        409
      );
    }

    const notified = await notifyDeciders({
      req,
      locale: params.locale,
      submit,
      requesterName: personName(user),
      requesterEmail: emailAddress,
      message,
    });
    await AccessRequest.updateOne({ _id: request._id }, { $set: { notified } });

    const data: OwnAccessRequestResponse = {
      hasAccess: false,
      ...ownAccessRequestView({ status: "pending", requestedAt: now }, now),
    };
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
