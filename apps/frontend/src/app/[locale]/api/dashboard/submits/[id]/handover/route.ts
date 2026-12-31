import { NextRequest } from "next/server";
import { canRelease } from "@com.synergy/frontend-backend-dashboard/access";
import {
  HandoverFolder,
  parseHandoverItems,
  releaseProblem,
} from "@com.synergy/frontend-backend-dashboard/documents/handover";
import {
  readHandover,
  saveHandover,
} from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  editDraft,
  newDraft,
  nextVersion,
  personAuthor,
  Release,
  releaseChange,
  releaseDraft,
  withdraw,
} from "@com.synergy/frontend-backend-dashboard/platform/release";
import { recordChanges } from "../../../_audit";
import { NO_ORDER_RIGHT, OrderGate } from "../../../_order";
import {
  badRequest,
  failed,
  forbidden,
  readJsonBody,
} from "../../../_submitWrite";
import { changedMeanwhile, NO_RELEASE_RIGHT } from "../papers/_papers";
import {
  answerWithHandover,
  handoverFiles,
  isShared,
  openHandover,
} from "./_handover";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string } };

async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openHandover(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    return await answerWithHandover(gate);
  } catch (error) {
    return failed(error);
  }
}

const record = (gate: OrderGate, before: HandoverFolder, after: Release) =>
  recordChanges(
    gate.ctx,
    // One folder per Anfrage: it needs no id of its own.
    {
      entityType: "document",
      entityId: gate.submitId,
      submitId: gate.submitId,
    },
    "update",
    "release",
    [releaseChange(before.release, after)],
    "Abschlussmappe"
  );

/** { revision, items: [{ filePath, group }] } saves the folder. */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await openHandover(req, params.id);
  if ("error" in gate) return gate.error;
  if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
  try {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();
    const folder = await readHandover(gate.submitId);
    if (body.revision !== (folder?.revision ?? 0)) return changedMeanwhile();
    const by = personAuthor(gate.ctx);
    const edited = folder
      ? editDraft(folder.release, by)
      : { release: newDraft(by) };
    if ("error" in edited) {
      return changedMeanwhile(
        "Zuerst die Freigabe für den Kunden zurücknehmen."
      );
    }
    const { all, readable } = await handoverFiles(gate);
    const before = folder?.items ?? [];
    const items = parseHandoverItems(body.items, readable, before, all);
    if ("error" in items) return badRequest(items.error);
    const saved = await saveHandover(gate.submitId, folder, {
      items: items.value,
      release: edited.release,
    });
    return saved ? await answerWithHandover(gate) : changedMeanwhile();
  } catch (error) {
    return failed(error);
  }
}

/** { revision, action: "release" | "withdraw" }: may the customer see it? */
async function handlePatch(req: NextRequest, { params }: Params) {
  const gate = await openHandover(req, params.id);
  if ("error" in gate) return gate.error;
  if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
  if (!canRelease(gate.ctx)) return forbidden(NO_RELEASE_RIGHT);
  try {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();
    const folder = await readHandover(gate.submitId);
    if (!folder || body.revision !== folder.revision) return changedMeanwhile();
    const by = personAuthor(gate.ctx);
    const { items } = folder;

    if (body.action === "withdraw") {
      const gone = withdraw(folder.release, by);
      if ("error" in gone) return changedMeanwhile(gone.error);
      // Open for changes again at once, as the next version.
      const next = nextVersion(gone.release, by);
      if ("error" in next) return changedMeanwhile(next.error);
      const saved = await saveHandover(gate.submitId, folder, {
        items,
        release: next.release,
      });
      if (!saved) return changedMeanwhile();
      await record(gate, folder, gone.release);
      return await answerWithHandover(gate);
    }
    if (body.action !== "release" || isShared(folder)) return badRequest();

    const { all, readable } = await handoverFiles(gate);
    const problem = releaseProblem(items, readable, all);
    if (problem) return changedMeanwhile(problem);
    const result = releaseDraft(
      folder.release,
      by,
      await isFeatureOn("releaseSecondPerson")
    );
    if ("error" in result) return changedMeanwhile(result.error);
    const saved = await saveHandover(gate.submitId, folder, {
      items,
      release: result.release,
    });
    if (!saved) return changedMeanwhile();
    await record(gate, folder, result.release);
    return await answerWithHandover(gate);
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
export const PUT = projectRoute(handlePut);
export const PATCH = projectRoute(handlePatch);
