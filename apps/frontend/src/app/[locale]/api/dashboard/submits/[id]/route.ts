import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import { relinkSubmit } from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getAuth } from "@clerk/nextjs/server";
import {
  canReadSubmit,
  getSubmitUpdateRights,
  isSubmitOwner,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  membersChangedSince,
  sameMembers,
} from "@com.synergy/frontend-backend-dashboard/participants";
import {
  emailAddressFromBody,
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
  guestPart,
  MEMBERS_CHANGED,
  notFound,
  openSubmitForWrite,
  readJsonBody,
} from "../../_submitWrite";
import { recordChanges, setWithAudit } from "../../_audit";
import {
  asksForCustomerMail,
  mailCustomerAboutStep,
} from "../../_customerMail";
import { emitStepChange, withCurrentStep } from "../../_currentStep";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import { measuresOfProject } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { isStepOfSubmit } from "@com.synergy/frontend-backend-dashboard/currentStep";
import { deleteSubmitWithBookings } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { DeletionRefused } from "@com.synergy/frontend-backend-dashboard/platform/deletionStep";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { contentsText } from "@com.synergy/frontend-backend-dashboard/submitContents";
import { countContents } from "@com.synergy/frontend-backend-dashboard/submitContentStore";
import type { CustomerMailResult } from "@com.synergy/frontend-backend-dashboard/mail/stepChangeMail";
import { linkOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { leaveSubmitContent } from "../../_memberAccounts";
import { companyOfProjectPage } from "../../_ownProjects";
import { projectRoute } from "../../_company";
import { findCustomerId } from "../../_memberAccounts";
import {
  keepUpWithCustomer,
  settleCustomerCompany,
} from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import {
  changeMembers,
  settleGuests,
  withoutFormerGuests,
} from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";

async function handleGet(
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

    const [data, company, part, measures] = await Promise.all([
      withCurrentStep(submit),
      companyOfProjectPage(ctx.company),
      guestPart(ctx, id, submit),
      measuresOfProject(submit),
    ]);
    if (part === "customer") {
      await findCustomerId(submit.emailAddress)
        .then((customerId) => keepUpWithCustomer(id, customerId, ctx))
        // The page itself is there without it.
        .catch((error) => console.error("KEEP_UP_FAILED", id, error));
    }
    return NextResponse.json({
      success: true,
      data: {
        ...data,
        company,
        ...(measures.length ? { measures } : {}),
        ...(part === "customer" ? { isForCustomer: true } : {}),
      },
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

const FORMER_GUEST =
  "Eine Person in dieser Liste war über eine Subfirma dabei, deren Auftrag beendet ist. Bitte laden Sie die Seite neu. Soll sie weiter dabei sein, laden Sie sie mit ihrer E-Mail-Adresse ein.";

async function handlePut(
  req: NextRequest,
  { params }: { params: { id: string; locale?: string } }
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
      const stored = await Submit.findById(gate.submitId, "data").lean<{
        data?: unknown;
      }>();
      const emailAddress = emailAddressFromBody(body, stored?.data);
      if (emailAddress !== undefined) update.emailAddress = emailAddress;
    }
    const newMembers = Array.isArray(update.members)
      ? await attachAccountIds(update.members as StoredMember[])
      : null;
    delete update.members;
    if (newMembers && membersChangedSince(body, gate.submit.members)) {
      return json({ success: false, error: MEMBERS_CHANGED }, 409);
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

    if (newMembers) {
      // The list may be older than the end of a job (portal/assignmentStore).
      const current = await withoutFormerGuests(gate.submitId, newMembers);
      if (current.length < newMembers.length) {
        return json({ success: false, error: FORMER_GUEST }, 409);
      }
      await leaveSubmitContent(
        gate.submitId,
        gate.submit,
        newMembers,
        gate.ctx
      );
      let isOutdated = false;
      const saved = await changeMembers(
        gate.submitId,
        (now) => {
          isOutdated = !sameMembers(now, gate.submit.members);
          return isOutdated
            ? null
            : newMembers.map((member) => ({ ...member }));
        },
        gate.ctx
      );
      if (!saved) return notFound();
      if (isOutdated) {
        return json({ success: false, error: MEMBERS_CHANGED }, 409);
      }
      await settleGuests(gate.submitId, gate.ctx);
    }

    // „Kunden informieren“: the step is saved on its own, and only if it
    // really changes, so that two clicks send one mail.
    const filter = { _id: gate.submitId };
    let customerMail: CustomerMailResult | undefined;
    if (
      await asksForCustomerMail(body, {
        submitId: gate.submitId,
        mayChangeStatus: rights.status,
        stepId: update.currentStepId,
      })
    ) {
      const { currentStepId } = update;
      delete update.currentStepId;
      const moved = await setWithAudit(
        Submit,
        { ...filter, currentStepId: { $ne: currentStepId } },
        { currentStepId },
        gate.ctx,
        {
          entityType: "submit",
          entityId: gate.submitId,
          submitId: gate.submitId,
        }
      );
      if (moved) {
        await emitStepChange(gate.submitId, moved, currentStepId, gate.ctx);
        customerMail = await mailCustomerAboutStep({
          origin: await linkOrigin(req.nextUrl.origin),
          locale: params.locale,
          submitId: gate.submitId,
          stepId: String(currentStepId),
        });
      }
    }

    // Status, current step and e-mail address go into the change log.
    if (Object.keys(update).length) {
      const before = await setWithAudit(Submit, filter, update, gate.ctx, {
        entityType: "submit",
        entityId: gate.submitId,
        submitId: gate.submitId,
      });
      if (!before) return notFound();
      if ("emailAddress" in update) {
        await settleCustomerCompany(
          gate.submitId,
          update.emailAddress as string | null,
          gate.ctx
        );
      }
      await emitStepChange(
        gate.submitId,
        before,
        update.currentStepId,
        gate.ctx
      );
      if ("emailAddress" in update) await relinkSubmit(gate.submitId);
    }
    const submit = await Submit.findOne(filter);
    if (!submit) return notFound();
    // Some may change the step without being let in, and somebody may just
    // have taken themselves out: like the page, only for those who may read.
    const mayRead = await canReadSubmit(
      gate.ctx,
      submit,
      gate.getEmailAddresses
    );
    return json({
      success: true,
      ...(mayRead ? { data: await withCurrentStep(submit) } : {}),
      ...(customerMail ? { customerMail } : {}),
    });
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(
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
    const [before, contents] = await Promise.all([
      Submit.findById(submitId, "createdAt").lean<{ createdAt: Date }>(),
      countContents(submitId),
    ]);
    if (!before) return notFound();
    // With all its content (platform/submitDeletion.ts). Also frees the
    // Montagekalender: bookings + occupied team-days.
    const submit = await deleteSubmitWithBookings(submitId);
    if (submit.deletedSubmit === 0) return notFound();
    // The entry outlives the Anfrage: nothing about the customer is in it.
    const day = formatDay(todayInVienna(new Date(before.createdAt)));
    await recordChanges(
      gate.ctx,
      { entityType: "submit", entityId: submitId, submitId },
      "delete",
      "value",
      [
        {
          key: "Inhalt",
          before: contentsText(contents) || "ohne Inhalt",
          after: null,
        },
      ],
      `eingegangen am ${day}`
    );
    return json({ success: true, data: submit });
  } catch (error) {
    // Something in it has to be kept, e.g. an invoice: nothing was deleted.
    if (error instanceof DeletionRefused) {
      return json({ success: false, error: error.message }, 409);
    }
    return failed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true });
export const PUT = projectRoute(handlePut);
export const DELETE = projectRoute(handleDelete);
