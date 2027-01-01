import { NextRequest } from "next/server";
import { requestsOf } from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import {
  answeredQuestions,
  suggestionsFrom,
} from "@com.synergy/frontend-backend-dashboard/requests/suggestions";
import { requirementsFor } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import {
  countedServices,
  type ProjectOfServices,
  SERVICE_FIELDS,
  valuesOfProject,
} from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { json } from "../../../../_auth";
import { projectRoute } from "../../../../_company";
import { openRequestsToManage, requestFailed } from "../../../../_requests";
import { notFound } from "../../../../_submitWrite";

/** What the services of the project need and nobody has asked for yet. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openRequestsToManage(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const project = await Submit.findById(
      gate.submitId,
      SERVICE_FIELDS
    ).lean<ProjectOfServices>();
    if (!project) return notFound();
    const services = await countedServices(project);
    const [requests, values] = await Promise.all([
      requestsOf(gate.submitId),
      services.length ? valuesOfProject(project) : {},
    ]);
    return json({
      success: true,
      data: {
        suggestions: suggestionsFrom({
          requirements: requirementsFor({ services, values }),
          requests,
          questions: answeredQuestions(project.data),
        }),
      },
    });
  } catch (error) {
    return requestFailed(error);
  }
}

export const GET = projectRoute(handleGet);
