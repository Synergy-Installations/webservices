import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";
import { emitPlaced } from "@com.synergy/frontend-backend-dashboard/calendar/bookingEvents";
import { sendPlacedMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import {
  customerFromForm,
  invitationLinks,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { noteFailure } from "@com.synergy/frontend-backend-dashboard/closing/noteFailure";
import type { DefaultMemberUser } from "@com.synergy/frontend-backend-dashboard/defaultMembers";
import {
  checkAnswers,
  type CheckedAnswers,
  contactOf,
  type MontageAnswer,
} from "@com.synergy/frontend-backend-dashboard/forms/answers";
import {
  customerMail,
  fullFormMail,
  officeFormMail,
} from "@com.synergy/frontend-backend-dashboard/forms/formMails";
import {
  givePlaceBack,
  type OnlineForm,
  takePlace,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import {
  answerRows,
  buildSubmitData,
  type StoredAnswers,
} from "@com.synergy/frontend-backend-dashboard/forms/submitData";
import { localeOf } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { scheduleSubmit } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import {
  companyIdentity,
  linkOrigin,
} from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { sendOwnFormMail } from "../../../../../../../lib/publicForms/ownFormMail";
import { settlePv } from "../../../../../../../lib/publicForms/ownFormPv";
import { json } from "../../../../dashboard/_auth";
import { formRoute } from "../../../../dashboard/_company";
import { createSubmit } from "../../../../dashboard/_createSubmit";
import { findPerson } from "../../../../dashboard/_people";
import { openVisit, refuseForm } from "../../../_ownForm";

export const runtime = "nodejs";

type Params = { params: { slug: string } };
type Montage = "booked" | "taken" | null;

const done = (montage: Montage = null) =>
  json({ success: true, data: { montage } }, 201);

/**
 * An Anfrage from an own questionnaire: { visit, answers, extraNote }. It is
 * stored first; the appointment and the mails are extras that never undo it,
 * so nobody has to send it twice.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await openVisit(req, params.slug);
  if ("error" in opened) return opened.error;
  const { form, visit, body, rules, words } = opened;
  // A field people do not see. Programs fill it in and learn nothing here.
  if (body.extraNote) return done();

  const { minSeconds, perDay } = await featureConfig("questionnaires");
  if (Date.now() - visit.at < minSeconds * 1000) {
    return refuseForm(words("tooFast"), 429);
  }
  const checked = checkAnswers(form.definition, body.answers, rules);
  if ("errors" in checked) {
    return refuseForm(words("checkFields"), 400, { fields: checked.errors });
  }
  const contact = contactOf(checked.value);
  // A published questionnaire always asks for it.
  if (!contact) return refuseForm(words("checkFields"));

  // Sent twice, because the first answer did not arrive: one Anfrage.
  if (await isStored(form, visit.session)) return done();
  const { allowed } = await checkRateLimit("own-form-submit", req.headers);
  if (!allowed) return refuseForm(words("tooMany"), 429);
  const place = await takePlace(form.id, perDay);
  if (place !== "ok") {
    if (place === "firstFull") await noteFull(req, form, perDay);
    return refuseForm(words("dayFull"), 429);
  }

  let submitId: string;
  let data: StoredAnswers;
  let officeRows: [string, string][];
  try {
    const settled = await settlePv(checked.value);
    data = buildSubmitData(form.definition, settled.checked);
    officeRows = settled.officeRows;
    ({ _id: submitId } = await createSubmit({
      source: "questionnaire",
      questionnaire: {
        id: form.id,
        version: form.version,
        name: form.definition.sourceName.trim() || form.name,
        visit: visit.session,
      },
      title: form.name,
      emailAddress: contact.email,
      data,
      person: customerFromForm(data),
      template: form.definition.template,
      participants: await participantsOf(form),
    }));
  } catch (error) {
    console.error("OWN_FORM_NOT_SAVED", error);
    await givePlaceBack(form.id).catch(() => {});
    return refuseForm(words("failed"), 500);
  }

  const wish = montageOf(checked.value);
  const montage = wish && (await book(submitId, wish));
  await sendMails(req, {
    form,
    answers: [...answerRows(data), ...officeRows],
    submitId,
    email: contact.email,
    wish,
    montage,
  });
  return done(montage);
}

const isStored = async (form: OnlineForm, visit: string): Promise<boolean> =>
  !!(await Submit.exists({
    createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    "questionnaire.id": form.id,
    "questionnaire.visit": visit,
  }));

/** Whoever left the company in the meantime does not take part any more. */
async function participantsOf(form: OnlineForm): Promise<DefaultMemberUser[]> {
  const found = await Promise.all(form.definition.participants.map(findPerson));
  return found.flatMap((entry) =>
    entry ? [{ userUid: entry.person._id, userAuthId: entry.userAuthId }] : []
  );
}

const montageOf = ({
  shown,
  answers,
}: CheckedAnswers): MontageAnswer | null => {
  const question = shown
    .flatMap(({ questions }) => questions)
    .find(({ kind }) => kind === "montage");
  return ((question && answers[question.key]) as MontageAnswer) ?? null;
};

/** Everything it needs is read from the stored Anfrage, not from the page. */
async function book(submitId: string, wish: MontageAnswer): Promise<Montage> {
  try {
    if (!(await isFeatureOn("customerSelfBooking"))) return "taken";
    const result = await scheduleSubmit({
      submitId,
      startDate: wish.day,
      preferredTeamId: isValidObjectId(wish.teamId) ? wish.teamId : null,
      bookedBy: "customer",
      enforceBookingWindow: true,
    });
    await emitPlaced(result, { submitId, byUserId: null });
    await sendPlacedMails(result, {
      // Typed by a visitor whose e-mail address nobody has checked yet.
      hideAddressFromCustomer: true,
    });
    return "booked";
  } catch (error) {
    const isTaken = (error as { name?: string } | null)?.name;
    if (isTaken !== "ConflictError") {
      console.error("OWN_FORM_NOT_BOOKED", error);
    }
    return "taken";
  }
}

/** Never throws: the Anfrage is stored, and problems are in the report. */
async function sendMails(
  req: NextRequest,
  input: {
    form: OnlineForm;
    answers: [string, string][];
    submitId: string;
    email: string;
    wish: MontageAnswer | null;
    montage: Montage;
  }
): Promise<void> {
  const { form, submitId, email, wish, montage } = input;
  const { definition } = form;
  try {
    const { name, office } = await companyIdentity();
    const { projectUrl, signUpUrl } = invitationLinks({
      origin: await linkOrigin(req.nextUrl.origin),
      locale: localeOf(definition.language),
      submitId,
    });
    const day = wish && formatDay(wish.day);
    const toOffice = officeFormMail({
      form: form.name,
      answers: input.answers,
      montage:
        day &&
        (montage === "booked"
          ? day
          : `${day} war nicht mehr frei, bitte melden Sie sich mit einem neuen`),
      projectUrl,
    });
    const recipients = definition.recipients.length
      ? definition.recipients
      : office
        ? [office]
        : [];
    // Everybody can type a foreign address, so these have a lower limit.
    // Asked before the first mail starts: nothing waits between starting them
    // and looking at how they went, or a failed one ends the whole process.
    const mayAnswer =
      definition.mail.toCustomer &&
      (await checkRateLimit("own-form-mail", req.headers)).allowed;
    const mails = recipients.map((to) => sendOwnFormMail(to, toOffice, email));
    if (mayAnswer) {
      mails.push(
        sendOwnFormMail(
          email,
          customerMail({
            language: definition.language,
            mail: definition.mail,
            company: name,
            bookedDay: montage === "booked" ? day : null,
            signUpUrl,
            projectUrl,
          })
        )
      );
    }
    for (const result of await Promise.allSettled(mails)) {
      if (result.status === "rejected") {
        await noteFailure("formMail", result.reason, submitId);
      }
    }
  } catch (error) {
    console.error("OWN_FORM_MAILS_FAILED", error);
    await noteFailure("formMail", error, submitId);
  }
}

/** Once a day. The visitor gets the same answer whether it arrives or not. */
async function noteFull(
  req: NextRequest,
  form: OnlineForm,
  perDay: number
): Promise<void> {
  try {
    const { office } = await companyIdentity();
    if (!office) return;
    const origin = await linkOrigin(req.nextUrl.origin);
    await sendOwnFormMail(
      office,
      fullFormMail({
        form: form.name,
        perDay,
        settingsUrl: `${origin}/at-AT/dashboard/einstellungen`,
      })
    );
  } catch (error) {
    await noteFailure("formMail", error);
  }
}

export const POST = formRoute(handlePost);
