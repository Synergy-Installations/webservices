import { NextRequest } from "next/server";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import {
  canManageContentAccess,
  ContentAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { json } from "../../../../../../_auth";
import {
  failed,
  forbidden,
  mayWriteContent,
  notFound,
  openSubmitForWrite,
} from "../../../../../../_submitWrite";

/**
 * Removes one file entry from a vault. Own files: whoever may still write
 * into the vault. Files of other people: admins and members who manage the
 * vault ("Rechte zuteilen"). Before, every logged-in account could delete
 * any file of a public vault, and the file was not checked against vault and
 * Submit.
 */
export async function DELETE(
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
      ? await Asset.findOne(filter, "createdByUserId").lean<{
          createdByUserId?: unknown;
        }>()
      : null;
    if (!vault || !asset) return notFound();

    const ownFile =
      asset.createdByUserId != null &&
      String(asset.createdByUserId) === gate.ctx.dbUserId;
    const allowed = ownFile
      ? await mayWriteContent(gate, vault, "assets")
      : canManageContentAccess(gate.ctx, vault, "assets");
    if (!allowed) return forbidden();

    const result = await Asset.deleteOne(filter);
    return json({ success: true, data: result });
  } catch (error) {
    return failed(error);
  }
}
