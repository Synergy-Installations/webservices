import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getAuth } from "@clerk/nextjs/server";
import {
  canReadSubmit,
  getSubmitUpdateRights,
  isSubmitOwner,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  pickSubmitUpdate,
  StoredMember,
} from "@com.synergy/frontend-backend-dashboard/submitInput";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
  json,
  requireAdmin,
} from "../../_auth";
import {
  attachAccountIds,
  badRequest,
  failed,
  forbidden,
  notFound,
  openSubmitForWrite,
  readJsonBody,
} from "../../_submitWrite";
import { setWithAudit } from "../../_audit";
import { withCurrentStep } from "../../_currentStep";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import { isStepOfSubmit } from "@com.synergy/frontend-backend-dashboard/currentStep";
import { deleteSubmitWithBookings } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import AccessRequest from "@com.synergy/frontend-backend-dashboard/accessRequest";
import { toObjectId } from "../../_memberAccounts";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;
  if (!isValidObjectId(id)) {
    return NextResponse.json(
      { success: false, error: "Not found" },
      { status: 404 }
    );
  }
  // No Anfrage without a login, like every dashboard page.
  const { userId } = getAuth(req);
  if (!userId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  await dbConnect();

  try {
    const submit = await Submit.findById(id);
    if (!submit) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // The same rule as the inquiry list (`canReadSubmit`: admins,
    // "all:submits", montage admins, members with read right and the
    // customer via verified e-mail; an Anfrage is never public). Before, this
    // route only knew public, members by Clerk id and admins, so customers
    // and montage admins saw the project in the list but got "Unauthorized"
    // here.
    const ctx = await getAccessContextForUserId(userId);
    const allowed = await canReadSubmit(ctx, submit, () =>
      getClerkEmailAddresses(userId)
    );
    if (!allowed) {
      // 403, not 401: logged in, but not let in. The project page then
      // offers "Zugriff beantragen" (…/access-request).
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      data: await withCurrentStep(submit),
    });
  } catch (error) {
    console.error("Error fetching submit:", error);
    return new Response(JSON.stringify({ success: false, error: error }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;

  try {
    const body = await readJsonBody(req);
    // Admins need no e-mail lookup (Clerk API call).
    const isOwner =
      !gate.ctx.isAdmin &&
      (await isSubmitOwner(gate.submit, gate.getEmailAddresses));
    const rights = getSubmitUpdateRights(gate.ctx, gate.submit, isOwner);
    if (!Object.values(rights).some(Boolean)) return forbidden();

    // Only the fields this user may change (see pickSubmitUpdate). Before,
    // the customer could also change members, visibility, status and the
    // e-mail address that decides who owns the Submit.
    const update = pickSubmitUpdate(body, rights);
    if (rights.all) {
      const emailAddress = emailAddressFromBody(body);
      if (emailAddress !== undefined) update.emailAddress = emailAddress;
    }
    if (Array.isArray(update.members)) {
      update.members = await attachAccountIds(
        update.members as StoredMember[]
      );
    }
    // Only a step of this very Anfrage can be its current step.
    if (typeof update.currentStepId === "string") {
      const step = await Step.findById(update.currentStepId, "submitId").lean<{
        submitId?: unknown;
      }>();
      if (!isStepOfSubmit(step, gate.submitId)) {
        return badRequest("Dieser Schritt gehört nicht zu dieser Anfrage.");
      }
    }

    // Status, current step, members and e-mail address go into the change
    // log.
    const filter = { _id: gate.submitId };
    if (
      Object.keys(update).length &&
      !(await setWithAudit(Submit, filter, update, gate.ctx, {
        entityType: "submit",
        entityId: gate.submitId,
        submitId: gate.submitId,
      }))
    ) {
      return notFound();
    }
    const submit = await Submit.findOne(filter);
    if (!submit) return notFound();
    return json({ success: true, data: await withCurrentStep(submit) });
  } catch (error) {
    return failed(error);
  }
}

/**
 * The customer's e-mail address as an admin saves it: `emailAddress`, else
 * the e-mail answer of the form (as before).
 */
function emailAddressFromBody(body: unknown): string | undefined {
  const input = body as {
    emailAddress?: unknown;
    data?: { submit?: { form?: Record<string, unknown> } };
  } | null;
  if (typeof input?.emailAddress === "string" && input.emailAddress) {
    return input.emailAddress;
  }
  const formElements = Object.values(input?.data?.submit?.form ?? {}) as {
    uid?: unknown;
    selected?: { inputValue?: unknown };
  }[];
  const answer = formElements.find(
    (element) => element?.uid === "submit-form-email"
  )?.selected?.inputValue;
  return typeof answer === "string" ? answer : undefined;
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  // Deleting an inquiry also deletes its Montagetermin and customer data,
  // so it is reserved for full admins ("Alle Anfragen lesen" is a read
  // right and could delete inquiries before).
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const { id: submitId } = params;
  if (!isValidObjectId(submitId)) return notFound();

  try {
    // Also frees the Montagekalender: bookings + occupied team-days.
    const submit = await deleteSubmitWithBookings(submitId);
    if (submit.deletedSubmit === 0) return notFound();
    // Requests for access to it have nothing left to decide.
    await AccessRequest.deleteMany({ submitId: toObjectId(submitId) }).catch(
      (error: unknown) => console.error("ACCESS_REQUEST_CLEANUP_FAILED", error)
    );
    return json({ success: true, data: submit });
  } catch (error) {
    return failed(error);
  }
}
