import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  CustomerMailResult,
  stepChangeMail,
  wantsCustomerMail,
} from "@com.synergy/frontend-backend-dashboard/mail/stepChangeMail";
import { extractSubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import { dashboardLinks } from "@com.synergy/frontend-backend-dashboard/participants";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { sendDashboardMail } from "@com.synergy/frontend-backend-dashboard/sendDashboardMail";
import { projectStepText } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { loadStepTexts } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import { linkLocale } from "./_invitations";
import { ownText } from "@com.synergy/frontend-backend-dashboard/builder/ownText";

/** Does this save ask for a mail to the customer, and may it send one? */
export async function asksForCustomerMail(
  body: unknown,
  input: { submitId: string; mayChangeStatus: boolean; stepId: unknown }
): Promise<boolean> {
  const requested = (body as { notifyCustomer?: unknown } | null)
    ?.notifyCustomer;
  if (requested !== true) return false;
  const [featureOn, submit] = await Promise.all([
    isFeatureOn("customerStepMail"),
    Submit.findById(input.submitId, "currentStepId emailAddress").lean<{
      currentStepId?: unknown;
      emailAddress?: string;
    }>(),
  ]);
  return wantsCustomerMail({
    requested,
    featureOn,
    mayChangeStatus: input.mayChangeStatus,
    before: submit?.currentStepId ? String(submit.currentStepId) : null,
    after: input.stepId ? String(input.stepId) : null,
    emailAddress: submit?.emailAddress,
  });
}

/**
 * Tells the customer about the new current step. Goes to the address of the
 * Anfrage and nowhere else. Runs after the step is saved and never fails the
 * request.
 */
export async function mailCustomerAboutStep(input: {
  origin: string;
  locale?: string;
  submitId: string;
  stepId: string;
}): Promise<CustomerMailResult> {
  try {
    const [step, submit, texts] = await Promise.all([
      Step.findOne(
        { _id: input.stepId, submitId: input.submitId },
        "title serviceKeys"
      ).lean<{ title?: string; serviceKeys?: string[] }>(),
      Submit.findById(input.submitId).lean<{
        emailAddress?: string;
        services?: unknown;
      }>(),
      loadStepTexts(),
    ]);
    const to = submit?.emailAddress?.trim();
    if (!step?.title || !to) return "failed";
    await sendDashboardMail(
      to,
      stepChangeMail(
        {
          stepTitle: step.title,
          text: await projectStepText(
            submit,
            texts.textOf(step.title),
            step.serviceKeys
          ),
          // Not the title of the Anfrage, which stands in for a missing name.
          customerName: extractSubmitFields({ ...submit, title: "" })
            .customerName,
          projectUrl: dashboardLinks({
            origin: input.origin,
            locale: linkLocale(input.locale),
            submitId: input.submitId,
          }).projectUrl,
        },
        await ownText("stepChange")
      )
    );
    return "sent";
  } catch (error) {
    console.error("CUSTOMER_STEP_MAIL_FAILED", input.submitId, error);
    return "failed";
  }
}
