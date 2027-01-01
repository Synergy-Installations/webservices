import { NextRequest } from "next/server";
import { createTranslator } from "next-intl";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import { canRelease } from "@com.synergy/frontend-backend-dashboard/access";
import {
  isPrintablePhoto,
  mayReadPaper,
  Paper,
  paperOverview,
} from "@com.synergy/frontend-backend-dashboard/documents/papers";
import { readPapers } from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import { prefillPaper } from "@com.synergy/frontend-backend-dashboard/documents/prefill";
import {
  ProjectKnowledge,
  readProject,
} from "@com.synergy/frontend-backend-dashboard/documents/projectFactStore";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { json } from "../../../_auth";
import { NO_ORDER_RIGHT, OrderGate, openOrder } from "../../../_order";
import { filesForUser } from "../../../_projectFiles";
import { forbidden, notFound } from "../../../_submitWrite";

/** The papers are German, whatever language the page has. */
const planTexts = createTranslator({
  locale: "at-AT",
  messages: german as Record<string, any>,
  namespace: "LandingPage.PvConfigurator",
}) as Translate;

export const loadProject = (
  submitId: string
): Promise<ProjectKnowledge | null> => readProject(submitId, planTexts);

export const NO_RELEASE_RIGHT =
  "Freigeben darf nur, wer bei „Rechte“ das Recht zum Freigeben hat.";

export const changedMeanwhile = (
  error = "Das hat gerade jemand geändert. Bitte die Seite neu laden."
) => json({ success: false, error }, 409);

/** Office and Monteure; customers have the Abschlussmappe. */
export const openPapers = (
  req: NextRequest,
  submitId: string,
  otherIds?: string[]
) => openOrder(req, submitId, "workDocuments", ["office", "crew"], otherIds);

/** One paper this user may read, with all versions of the Anfrage. */
export async function openPaper(
  req: NextRequest,
  { id, paperId }: { id: string; paperId: string },
  /** Only for those who may write papers. */
  toWrite: boolean
): Promise<
  { gate: OrderGate; paper: Paper; papers: Paper[] } | { error: Response }
> {
  const gate = await openPapers(req, id, [paperId]);
  if ("error" in gate) return gate;
  if (toWrite && !gate.mayManage) return { error: forbidden(NO_ORDER_RIGHT) };
  const papers = await readPapers(gate.submitId);
  const paper = papers.find((entry) => entry._id === paperId);
  // A Monteur does not learn that there is a draft.
  if (!paper || !mayReadPaper(gate.role, paper, papers)) {
    return { error: notFound() };
  }
  return { gate, paper, papers };
}

const rightsOf = ({ ctx, mayManage }: OrderGate) => ({
  mayManage,
  mayRelease: mayManage && canRelease(ctx),
});

export async function answerWithPapers(gate: OrderGate): Promise<Response> {
  return json({
    success: true,
    data: {
      ...rightsOf(gate),
      papers: paperOverview(gate.role, await readPapers(gate.submitId)),
    },
  });
}

/**
 * One paper. Whoever writes it also gets what the project knows by now
 * (`suggested`) and the photos to choose from.
 */
export async function answerWithPaper(
  gate: OrderGate,
  paperId: string,
  status = 200
): Promise<Response> {
  const paper = (await readPapers(gate.submitId)).find(
    (entry) => entry._id === paperId
  );
  if (!paper) return notFound();
  const { state, version, released } = paper.release;
  const isEditable = gate.mayManage && state === "draft";
  const [project, files] = isEditable
    ? await Promise.all([loadProject(gate.submitId), filesForUser(gate)])
    : [null, []];
  return json(
    {
      success: true,
      data: {
        ...rightsOf(gate),
        _id: paper._id,
        kind: paper.kind,
        ...(paper.services ? { services: paper.services } : {}),
        values: paper.values,
        photos: paper.photos,
        revision: paper.revision,
        state,
        version,
        releasedAt: released?.at ?? null,
        ...(isEditable
          ? {
              questions: paper.questions,
              suggested: project ? prefillPaper(paper.kind, project.facts) : {},
              files: files.filter(isPrintablePhoto),
            }
          : {}),
      },
    },
    status
  );
}
