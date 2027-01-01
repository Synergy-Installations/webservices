import { NextRequest } from "next/server";
import { canRelease } from "@com.synergy/frontend-backend-dashboard/access";
import { paperDefinition } from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import { openPaperPdf } from "@com.synergy/frontend-backend-dashboard/documents/paperPdf";
import {
  Paper,
  parsePaperPhotos,
  parsePaperValues,
  parseQuestions,
} from "@com.synergy/frontend-backend-dashboard/documents/papers";
import {
  deleteDraft,
  saveDraft,
  saveWithdrawn,
} from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import { storedFileOf } from "@com.synergy/frontend-backend-dashboard/documents/projectFiles";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  editDraft,
  personAuthor,
  Release,
  releaseChange,
  releaseDraft,
  withdraw,
} from "@com.synergy/frontend-backend-dashboard/platform/release";
import { recordChanges } from "../../../../_audit";
import type { OrderGate } from "../../../../_order";
import { filesForUser } from "../../../../_projectFiles";
import {
  badRequest,
  failed,
  forbidden,
  readJsonBody,
} from "../../../../_submitWrite";
import {
  answerWithPaper,
  answerWithPapers,
  changedMeanwhile,
  NO_RELEASE_RIGHT,
  openPaper,
} from "../_papers";
import { projectRoute } from "../../../../_company";

/** Releasing also makes the PDF. */
export const maxDuration = 60;

type Params = { params: { id: string; paperId: string } };

async function handleGet(req: NextRequest, { params }: Params) {
  const opened = await openPaper(req, params, false);
  if ("error" in opened) return opened.error;
  try {
    return await answerWithPaper(opened.gate, opened.paper._id);
  } catch (error) {
    return failed(error);
  }
}

const record = (gate: OrderGate, before: Paper, after: Release) =>
  recordChanges(
    gate.ctx,
    { entityType: "document", entityId: before._id, submitId: gate.submitId },
    "update",
    "release",
    [releaseChange(before.release, after)],
    paperDefinition(before.kind).label
  );

/** Takes back a released version; false if it was changed in between. */
async function takeBack(gate: OrderGate, paper: Paper): Promise<boolean> {
  const result = withdraw(paper.release, personAuthor(gate.ctx));
  if ("error" in result) return false;
  if (!(await saveWithdrawn(gate.submitId, paper, result.release))) {
    return false;
  }
  await record(gate, paper, result.release);
  return true;
}

/**
 * { revision, values, photos, questions } saves the draft;
 * { revision, action: "release" | "withdraw" } decides who may read it.
 */
async function handlePatch(req: NextRequest, { params }: Params) {
  const opened = await openPaper(req, params, true);
  if ("error" in opened) return opened.error;
  const { gate, paper, papers } = opened;
  const { submitId } = gate;
  const by = personAuthor(gate.ctx);
  try {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();
    if (body.revision !== paper.revision) return changedMeanwhile();

    if (body.action !== undefined) {
      if (!canRelease(gate.ctx)) return forbidden(NO_RELEASE_RIGHT);
      if (body.action === "withdraw") {
        return (await takeBack(gate, paper))
          ? await answerWithPapers(gate)
          : changedMeanwhile();
      }
      if (body.action !== "release") return badRequest();
      const result = releaseDraft(
        paper.release,
        by,
        await isFeatureOn("releaseSecondPerson")
      );
      if ("error" in result) return changedMeanwhile(result.error);
      const { release } = result;
      if (!(await saveDraft(submitId, paper, { release }))) {
        return changedMeanwhile();
      }
      await record(gate, paper, release);
      // The new version replaces the old one. Until then both are released
      // and the newest counts, so nobody stands there without a paper.
      for (const old of papers) {
        const isOut =
          old.release.state === "released" || old.release.state === "sent";
        if (old.kind === paper.kind && isOut) await takeBack(gate, old);
      }
      // Ready for the site. If it fails, the first one to open it tries again.
      await openPaperPdf(
        submitId,
        { ...paper, release },
        req.nextUrl.origin
      ).catch((reason: unknown) => console.error("PAPER_PDF_FAILED", reason));
      return await answerWithPapers(gate);
    }

    const edited = editDraft(paper.release, by);
    if ("error" in edited) return changedMeanwhile(edited.error);
    const photos = parsePaperPhotos(
      paper.kind,
      body.photos,
      [
        ...paper.photos.map((photo) => photo.file),
        ...(await filesForUser(gate)).map(storedFileOf),
      ],
      paper.services
    );
    if ("error" in photos) return badRequest(photos.error);
    const saved = await saveDraft(submitId, paper, {
      values: parsePaperValues(paper.kind, body.values, paper.services),
      photos: photos.value,
      questions: parseQuestions(body.questions),
      release: edited.release,
    });
    return saved ? await answerWithPaper(gate, paper._id) : changedMeanwhile();
  } catch (error) {
    return failed(error);
  }
}

/** Throws the draft away; what was released stays. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const opened = await openPaper(req, params, true);
  if ("error" in opened) return opened.error;
  try {
    return (await deleteDraft(opened.gate.submitId, opened.paper._id))
      ? await answerWithPapers(opened.gate)
      : changedMeanwhile("Nur ein Entwurf lässt sich löschen.");
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
export const PATCH = projectRoute(handlePatch);
export const DELETE = projectRoute(handleDelete);
