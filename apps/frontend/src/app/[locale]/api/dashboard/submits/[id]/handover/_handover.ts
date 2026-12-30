import { NextRequest } from "next/server";
import { canRelease } from "@com.synergy/frontend-backend-dashboard/access";
import {
  guessGroup,
  HandoverFolder,
  handoverGroups,
  hiddenItems,
} from "@com.synergy/frontend-backend-dashboard/documents/handover";
import { readHandover } from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import { readProjectFiles } from "@com.synergy/frontend-backend-dashboard/documents/projectFileStore";
import { json } from "../../../_auth";
import { OrderGate, openOrder } from "../../../_order";
import { filesForUser } from "../../../_projectFiles";

/** Office and customer; Monteure have the papers for the site. */
export const openHandover = (req: NextRequest, submitId: string) =>
  openOrder(req, submitId, "handoverFolder", ["office", "customer"]);

export const isShared = (folder: HandoverFolder | null): boolean =>
  folder?.release.state === "released";

/**
 * `readable`: what this user may see in the folder. For the office that is
 * what they may read in the Anfrage; for the customer the release decides,
 * so ask `isShared` first.
 */
export async function handoverFiles(gate: OrderGate) {
  const all = await readProjectFiles(gate.submitId);
  return {
    all,
    readable: gate.role === "customer" ? all : await filesForUser(gate),
  };
}

export async function answerWithHandover(gate: OrderGate): Promise<Response> {
  const folder = await readHandover(gate.submitId);
  const items = folder?.items ?? [];
  const shared = {
    isShared: isShared(folder),
    sharedAt: isShared(folder) ? (folder?.release.released?.at ?? null) : null,
  };
  if (gate.role === "customer") {
    const groups = shared.isShared
      ? handoverGroups(items, (await handoverFiles(gate)).readable)
      : [];
    return json({
      success: true,
      data: {
        ...shared,
        groups: groups.filter((group) => group.files.length > 0),
      },
    });
  }
  const { all, readable } = await handoverFiles(gate);
  return json({
    success: true,
    data: {
      ...shared,
      groups: handoverGroups(items, readable),
      mayManage: gate.mayManage,
      mayRelease: gate.mayManage && canRelease(gate.ctx),
      revision: folder?.revision ?? 0,
      hidden: hiddenItems(items, readable, all).length,
      files: readable.map((file) => ({ ...file, guess: guessGroup(file) })),
    },
  });
}
