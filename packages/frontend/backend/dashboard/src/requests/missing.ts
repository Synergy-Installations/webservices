/**
 * What the services of a project need and nobody has sent or been asked for
 * yet. For the office, for „Abläufe“ and their assistant. Server only.
 */
import Submit from "../db/models/submit";
import { requirementsFor } from "../services/ofProject";
import {
  countedServices,
  type ProjectOfServices,
  SERVICE_FIELDS,
  valuesOfProject,
} from "../services/serviceStore";
import { isOpen } from "./request";
import { requestsOf } from "./requestStore";
import {
  answeredQuestions,
  type RequestSuggestion,
  suggestionsFrom,
} from "./suggestions";

/** Null: the project is gone. */
export async function missingFor(
  submitId: string
): Promise<RequestSuggestion[] | null> {
  const project = await Submit.findById(
    submitId,
    SERVICE_FIELDS
  ).lean<ProjectOfServices>();
  if (!project) return null;
  const services = await countedServices(project);
  const [requests, values] = await Promise.all([
    requestsOf(submitId),
    services.length ? valuesOfProject(project) : {},
  ]);
  return suggestionsFrom({
    requirements: requirementsFor({ services, values }),
    requests,
    questions: answeredQuestions(project.data),
  });
}

/** Required of them and not in the questionnaire either, or asked and open. */
export async function isSomethingMissing(
  submitId: string,
  from: "customer" | "crew" = "customer"
): Promise<boolean> {
  const [requests, missing] = await Promise.all([
    requestsOf(submitId),
    missingFor(submitId),
  ]);
  return (
    requests.some(
      ({ state, isRequired, to }) => isRequired && to === from && isOpen(state)
    ) ||
    (missing ?? []).some(
      ({ request, known }) =>
        request.isRequired && request.to === from && !known
    )
  );
}
