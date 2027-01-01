import { NextRequest } from "next/server";
import { isDoneStatusLabel } from "@com.synergy/frontend-backend-dashboard/closing/doneLabel";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { customerView } from "@com.synergy/frontend-backend-dashboard/portal/customerView";
import { textForServices } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import { chosenServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { loadStepTexts } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import { withCurrentStep } from "../../../_currentStep";
import {
  openCustomerPage,
  partsFor,
  servicesOfStep,
} from "../../../_customerPage";
import { failed, notFound } from "../../../_submitWrite";

/**
 * The start page of a project for its customer (portal/customerView.ts). The
 * office gets the same as a preview, never more than the customer sees.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const opened = await openCustomerPage(req, params.id, "customerView");
  if ("error" in opened) return opened.error;
  const { gate, isPreview } = opened;
  try {
    const project = await Submit.findById(
      gate.submitId,
      "currentStepId services"
    );
    if (!project) return notFound();
    const [show, { currentStep }, { textOf }] = await Promise.all([
      featureConfig("customerView"),
      withCurrentStep(project),
      loadStepTexts(),
    ]);
    const step = currentStep?.title?.trim() ?? "";
    const services = await chosenServices(project);
    return json({
      success: true,
      data: customerView(show, {
        isPreview,
        step,
        isDone: !!step && isDoneStatusLabel(step),
        text: services.length
          ? textForServices(
              textOf(step),
              services,
              await servicesOfStep(project.currentStepId)
            )
          : textOf(step),
        services: services.map(({ name }) => name),
        ...(await partsFor(opened, show)),
      }),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
