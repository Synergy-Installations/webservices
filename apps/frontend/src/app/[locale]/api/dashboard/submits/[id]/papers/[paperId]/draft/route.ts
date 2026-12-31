import { NextRequest } from "next/server";
import { ClaudeError } from "@com.synergy/frontend-backend-dashboard/ai/askClaude";
import {
  draftedFields,
  draftPaper,
} from "@com.synergy/frontend-backend-dashboard/documents/draftPaper";
import { saveDraft } from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import { prefillPaper } from "@com.synergy/frontend-backend-dashboard/documents/prefill";
import {
  CLAUDE,
  editDraft,
} from "@com.synergy/frontend-backend-dashboard/platform/release";
import { json } from "../../../../../_auth";
import { requireFeature } from "../../../../../_features";
import { badRequest, failed, notFound } from "../../../../../_submitWrite";
import {
  answerWithPaper,
  changedMeanwhile,
  loadProject,
  openPaper,
} from "../../_papers";
import { projectRoute } from "../../../../../_company";

export const maxDuration = 60;

/**
 * „Entwurf mit Claude“: fills in the text sections nobody has written in yet
 * and lists what is missing. Stays a draft that the office checks.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; paperId: string } }
) {
  const opened = await openPaper(req, params, true);
  if ("error" in opened) return opened.error;
  const off = await requireFeature("workDocumentAiDraft");
  if (off) return off;
  const { gate, paper } = opened;
  try {
    const edited = editDraft(paper.release, CLAUDE);
    if ("error" in edited) return changedMeanwhile(edited.error);
    const project = await loadProject(gate.submitId);
    if (!project) return notFound();

    const known = prefillPaper(paper.kind, project.facts);
    // What a person wrote stays.
    const fields = draftedFields(paper.kind).filter(
      ({ key }) => !paper.values[key] || paper.values[key] === known[key]
    );
    if (!fields.length) {
      return badRequest(
        "Die Texte sind schon geschrieben. Claude füllt nur leere Felder aus."
      );
    }
    const draft = await draftPaper({
      kind: paper.kind,
      fields,
      values: paper.values,
      project,
    });
    const values = { ...paper.values };
    for (const { key } of fields) {
      if (draft.values[key]) values[key] = draft.values[key];
    }
    const saved = await saveDraft(gate.submitId, paper, {
      values,
      questions: draft.questions,
      release: edited.release,
    });
    return saved ? await answerWithPaper(gate, paper._id) : changedMeanwhile();
  } catch (error) {
    if (!(error instanceof ClaudeError)) return failed(error);
    console.error("PAPER_DRAFT_FAILED", error.reason, error.detail);
    return json({ success: false, error: error.message }, error.status);
  }
}

export const POST = projectRoute(handlePost, { costs: "ai" });
