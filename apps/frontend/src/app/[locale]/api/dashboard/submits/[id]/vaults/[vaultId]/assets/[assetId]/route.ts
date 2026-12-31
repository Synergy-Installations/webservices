import { NextRequest } from "next/server";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import {
  canManageContentAccess,
  ContentAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { askForRemoval } from "@com.synergy/frontend-backend-dashboard/storage/fileRemoval";
import { json } from "../../../../../../_auth";
import {
  failed,
  forbidden,
  mayDoInContent,
  notFound,
  openSubmitForWrite,
} from "../../../../../../_submitWrite";
import { projectRoute } from "../../../../../../_company";

/**
 * Removes one file entry from a vault. Own files: whoever may upload into
 * the vault ("Dokumente"). Files of other people: admins and members who may
 * edit the vault ("Bearbeiten") or manage it ("Rechte zuteilen"). Before,
 * every logged-in account could delete any file of a public vault, and the
 * file was not checked against vault and Submit.
 */
async function handleDelete(
  req: NextRequest,
  { params }: { params: { id: string; vaultId: string; assetId: string } }
) {
  const { id: submitId, vaultId, assetId } = params;
  const gate = await openSubmitForWrite(req, submitId, [vaultId, assetId]);
  if ("error" in gate) return gate.error;

  try {
    const vault = await Vault.findOne(
      { _id: vaultId, submitId },
      "visibility members"
    ).lean<ContentAccessShape>();
    const filter = { _id: assetId, vaultId, submitId };
    const asset = vault
      ? await Asset.findOne(filter, "createdByUserId asset").lean<{
          createdByUserId?: unknown;
          asset?: { filePath?: string };
        }>()
      : null;
    if (!vault || !asset) return notFound();

    const ownFile =
      asset.createdByUserId != null &&
      String(asset.createdByUserId) === gate.ctx.dbUserId;
    const allowed = ownFile
      ? await mayDoInContent(gate, vault, "documents", "assets")
      : canManageContentAccess(gate.ctx, vault, "assets") ||
        (await mayDoInContent(gate, vault, "edit", "assets"));
    if (!allowed) return forbidden();

    await askForRemoval([asset.asset?.filePath ?? []].flat());
    const result = await Asset.deleteOne(filter);
    return json({ success: true, data: result });
  } catch (error) {
    return failed(error);
  }
}

export const DELETE = projectRoute(handleDelete);
