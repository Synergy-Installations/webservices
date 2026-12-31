/** Brings one file to the server, as something the assistant can sort. */
import { companyFetch } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import {
  putFileWithGrant,
  type UploadGrant,
} from "../../shared/upload/tokenUpload";
import { shrinkPhoto } from "../orders/photoUpload";
import { UploadError } from "./fileQueue";

/** Photos of a phone are far larger than anybody needs; plans stay as sharp. */
const isCameraPhoto = ({ type }: File): boolean =>
  /^image\/(jpeg|heic|heif)$/i.test(type);

async function call(submitId: string, method: string, body: object) {
  const response = await companyFetch(
    `/api/dashboard/assistant/files?submitId=${encodeURIComponent(submitId)}`,
    {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  const answer = await response.json().catch(() => null);
  if (response.ok) return answer;
  if (response.status === 403) {
    throw new UploadError("Hier dürfen Sie keine Dateien ablegen.");
  }
  const { error } = answer ?? {};
  throw typeof error === "string" && /^[A-ZÄÖÜ„“].* .*\.$/.test(error)
    ? new UploadError(error)
    : new Error(`upload ${response.status}`);
}

export async function uploadFile(
  submitId: string,
  original: File
): Promise<string> {
  const file = isCameraPhoto(original) ? await shrinkPhoto(original) : original;
  const grant = (await call(submitId, "POST", {
    filename: file.name,
    contentType: file.type,
    size: file.size,
  })) as UploadGrant & { id: string };
  await putFileWithGrant(grant, file);
  await call(submitId, "PATCH", { id: grant.id });
  return grant.id;
}
