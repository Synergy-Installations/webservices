/**
 * Where the files of an answer go: the folder the office has chosen, else
 * one of its own. From then on they belong to the folder, and whoever may
 * open it sees them. Server only.
 */
import { Types } from "mongoose";
import Asset from "../db/models/asset";
import User from "../db/models/user";
import Vault from "../db/models/vault";
import { emitEvent } from "../platform/events";
import { askForRemoval } from "../storage/fileRemoval";
import type { RequestTo, StoredRequest } from "./request";

export const OWN_FOLDERS: Record<RequestTo, string> = {
  customer: "Vom Kunden",
  crew: "Vom Montageteam",
  person: "Angefordertes",
};

type Member = { userUid?: unknown };

/**
 * The folder for this request. Its own one is private: only the office reads
 * it, and the customer what came from them. Somebody else sees what they
 * have sent at the request itself, never what others have sent.
 */
async function folderOf(
  request: Pick<
    StoredRequest,
    "submitId" | "vaultId" | "to" | "createdByUserId"
  >,
  customerIds: readonly string[]
): Promise<{ _id: Types.ObjectId; stepId?: unknown }> {
  const { submitId, vaultId, to } = request;
  const chosen = vaultId
    ? await Vault.findOne({ _id: vaultId, submitId }, "stepId").lean<{
        _id: Types.ObjectId;
        stepId?: unknown;
      }>()
    : null;
  if (chosen) return chosen;

  const title = OWN_FOLDERS[to];
  const readers = [
    request.createdByUserId,
    ...(to === "customer" ? customerIds : []),
  ].filter((id): id is string => !!id);
  const users = await User.find(
    { _id: { $in: readers } },
    "createdUserAuthId"
  ).lean<{ _id: Types.ObjectId; createdUserAuthId?: string | null }[]>();
  const members = users.map((user) => ({
    userUid: String(user._id),
    ...(user.createdUserAuthId ? { userAuthId: user.createdUserAuthId } : {}),
    rights: ["read"],
    modifiedAt: new Date(),
  }));
  const existing = await Vault.findOne({ submitId, title }, "members").lean<{
    _id: Types.ObjectId;
    members?: Member[];
  }>();
  if (existing) {
    const there = new Set(
      (existing.members ?? []).map(({ userUid }) => String(userUid))
    );
    const missing = members.filter(({ userUid }) => !there.has(userUid));
    if (missing.length) {
      await Vault.updateOne(
        { _id: existing._id },
        { $push: { members: { $each: missing } } }
      );
    }
    return existing;
  }
  const last = await Vault.findOne({ submitId }, "order")
    .sort({ order: -1 })
    .lean<{ order?: number }>();
  return Vault.create({
    submitId,
    title,
    description: "Was angefordert und hier abgegeben wurde.",
    order: Math.floor(last?.order ?? 0) + 1,
    visibility: "private",
    members,
  });
}

/** Puts what is not there yet into the folder. Safe to do again. */
export async function placeFiles(
  request: StoredRequest,
  customerIds: readonly string[]
): Promise<void> {
  const { answer, submitId } = request;
  if (!answer?.files.length) return;
  const known = new Set(
    (
      await Asset.find(
        {
          submitId,
          "asset.filePath": {
            $in: answer.files.map(({ filePath }) => filePath),
          },
        },
        "asset.filePath"
      ).lean<{ asset?: { filePath?: string } }[]>()
    ).map(({ asset }) => asset?.filePath)
  );
  const missing = answer.files.filter(({ filePath }) => !known.has(filePath));
  if (!missing.length) return;
  const folder = await folderOf(request, customerIds);
  for (const { name, filePath, size, type, createdAt } of missing) {
    const asset = await Asset.create({
      submitId,
      vaultId: folder._id,
      ...(folder.stepId ? { stepId: folder.stepId } : {}),
      createdByUserId: answer.byUserId,
      requestId: request._id,
      description: request.title,
      asset: { name, filePath, size, type, createdAt, status: "uploaded" },
    });
    await emitEvent("fileAdded", {
      submitId,
      byUserId: answer.byUserId,
      assetId: String(asset._id),
      vaultId: String(folder._id),
    });
  }
}

/**
 * Files somebody has replaced or taken back: out of the folder and, if
 * nothing else uses them, out of the storage. Only what this request has put
 * there; the same file of somebody else stays.
 */
export async function takeFilesBack(
  { _id, submitId }: Pick<StoredRequest, "_id" | "submitId">,
  filePaths: readonly string[]
): Promise<void> {
  if (!filePaths.length) return;
  await askForRemoval(filePaths);
  await Asset.deleteMany({
    submitId,
    requestId: _id,
    "asset.filePath": { $in: [...filePaths] },
  });
}
