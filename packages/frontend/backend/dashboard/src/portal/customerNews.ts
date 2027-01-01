/**
 * „Auf dem Laufenden bleiben“: what a customer is told about their project
 * without having to do anything. How often is up to them (daily/notices.ts).
 * Names of steps, people and notes stay inside. Server only.
 */
import ProjectRequest from "../db/models/projectRequest";
import Step from "../db/models/step";
import { announce } from "../daily/notify";
import type { PlatformEvent } from "../platform/eventNames";
import { customerIdsOf, loadProject } from "../requests/requestPeople";
import { STEP_PHASES } from "../templates/stepTexts";
import { loadStepTexts } from "../templates/templateStore";

/** Only when the project comes to another part of the work. */
async function newPhase(
  submitId: string,
  stepId: string,
  previousStepId: string | null
): Promise<string | null> {
  const [steps, { textOf }] = await Promise.all([
    Step.find({ submitId }, "title").lean<{ _id: unknown; title?: string }[]>(),
    loadStepTexts(),
  ]);
  const phaseOf = (id: string | null) => {
    const step = steps.find(({ _id }) => String(_id) === id);
    return step?.title ? textOf(step.title).phase : null;
  };
  const phase = phaseOf(stepId);
  return phase === null || phase === phaseOf(previousStepId)
    ? null
    : `Ihr Projekt ist jetzt bei „${STEP_PHASES[phase]}“.`;
}

async function wordsOf(event: PlatformEvent): Promise<string | null> {
  switch (event.name) {
    case "stepChanged":
      return newPhase(event.submitId, event.stepId, event.previousStepId);
    case "requestAccepted": {
      const request = await ProjectRequest.findOne(
        { _id: event.requestId, submitId: event.submitId, to: "customer" },
        "title"
      ).lean<{ title: string }>();
      return request && `Danke, „${request.title}“ passt.`;
    }
    default:
      return null;
  }
}

export async function receiveCustomerNews(event: PlatformEvent): Promise<void> {
  if (event.viaImport) return;
  const text = await wordsOf(event);
  if (!text) return;
  const { submitId, byUserId } = event;
  const project = await loadProject(submitId);
  const people = await customerIdsOf(submitId, project?.emailAddress);
  await announce({
    to: people.filter((userId) => userId !== byUserId),
    notices: [
      {
        occasion: "progress",
        text,
        path: `/dashboard/submits/${submitId}`,
        submitId,
        key: `progress:${submitId}`,
      },
    ],
  });
}
