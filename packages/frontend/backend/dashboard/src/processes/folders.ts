/**
 * Files into other folders of the same project. Who can open a file is
 * decided by its folder, so moving one can show it to somebody. Server only.
 */
import type { MemberAccessShape } from "../auth/access";
import { toObjectIdString } from "../auth/submitInput";
import Asset from "../db/models/asset";
import Submit from "../db/models/submit";
import Vault from "../db/models/vault";

interface FolderAccess {
  visibility?: string;
  members?: readonly MemberAccessShape[] | null;
}

const readersOf = (members: FolderAccess["members"]): string[] =>
  (members ?? []).flatMap(({ userUid, userAuthId, rights }) =>
    rights?.includes("read")
      ? [toObjectIdString(userUid) ?? userAuthId ?? ""].filter(Boolean)
      : []
  );

/** Would somebody see a file there who does not see it here? Pure. */
export function showsMore(
  from: FolderAccess,
  to: FolderAccess,
  submitMembers: FolderAccess["members"]
): boolean {
  if (to.visibility === "public" && from.visibility !== "public") return true;
  const here = new Set(readersOf(from.members));
  if (from.visibility === "public") {
    readersOf(submitMembers).forEach((id) => here.add(id));
  }
  return readersOf(to.members).some((id) => !here.has(id));
}

export interface ProjectFolder extends FolderAccess {
  id: string;
  title: string;
}
export interface ProjectFile {
  assetId: string;
  name: string;
  type: string;
  filePath: string;
  vaultId: string;
  /** Handed over for a request: it stays where that put it. */
  isFixed: boolean;
}

/** The folders of the project itself; those of its steps stay as they are. */
export async function foldersOf(submitId: string): Promise<{
  folders: ProjectFolder[];
  files: ProjectFile[];
  submitMembers: MemberAccessShape[];
}> {
  const [vaults, submit] = await Promise.all([
    Vault.find({ submitId, stepId: null }, "title visibility members order")
      .sort({ order: 1 })
      .lean<(FolderAccess & { _id: unknown; title?: string })[]>(),
    Submit.findById(submitId, "members").lean<{
      members?: MemberAccessShape[];
    }>(),
  ]);
  const assets = await Asset.find(
    { submitId, vaultId: { $in: vaults.map(({ _id }) => _id) } },
    "asset vaultId requestId"
  )
    .sort({ _id: -1 })
    .limit(200)
    .lean<
      {
        _id: unknown;
        vaultId: unknown;
        requestId?: unknown;
        asset?: { name?: string; type?: string; filePath?: string };
      }[]
    >();
  return {
    folders: vaults.map(({ _id, title, visibility, members }) => ({
      id: String(_id),
      title: title?.trim() || "Ordner",
      visibility,
      members,
    })),
    files: assets.map(({ _id, vaultId, requestId, asset }) => ({
      assetId: String(_id),
      name: asset?.name ?? "Datei",
      type: asset?.type ?? "",
      filePath: asset?.filePath ?? "",
      vaultId: String(vaultId),
      isFixed: !!requestId,
    })),
    submitMembers: submit?.members ?? [],
  };
}

/** Only if it still lies where it lay. */
export async function moveFile(
  submitId: string,
  assetId: string,
  from: string,
  to: string
): Promise<boolean> {
  const target = await Vault.exists({ _id: to, submitId, stepId: null });
  if (!target) return false;
  const { modifiedCount } = await Asset.updateOne(
    { _id: assetId, submitId, vaultId: from },
    { $set: { vaultId: to } }
  );
  return modifiedCount > 0;
}
