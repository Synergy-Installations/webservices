/** Stores the example pictures of the company of the frame. Server only. */
import ServicePicture from "../db/models/servicePicture";
import { dbConnect } from "../db/utils/mongodb";
import { PICTURE_ID } from "./definition";
import { checkPicture, MAX_PICTURES } from "./picture";

export async function savePicture(
  name: string,
  bytes: Buffer
): Promise<{ id: string } | { error: string }> {
  const checked = checkPicture(bytes);
  if ("error" in checked) return checked;
  await dbConnect();
  if ((await ServicePicture.countDocuments({})) >= MAX_PICTURES) {
    return { error: `Höchstens ${MAX_PICTURES} Beispielbilder.` };
  }
  const { _id } = await ServicePicture.create({
    file: {
      name: name.trim().slice(0, 200) || "Beispielbild",
      type: checked.type,
      bytes,
    },
  });
  return { id: String(_id) };
}

/** The database gives bytes back as `Binary`. */
const toBuffer = (bytes: unknown): Buffer =>
  Buffer.isBuffer(bytes)
    ? bytes
    : Buffer.from((bytes as { value: () => Uint8Array }).value());

/** Null: this company has no such picture. */
export async function findPicture(
  id: string
): Promise<{ type: string; bytes: Buffer } | null> {
  if (!PICTURE_ID.test(id)) return null;
  await dbConnect();
  const doc = await ServicePicture.findById(id, "+file.bytes").lean<{
    file?: { type: string; bytes: unknown };
  }>();
  return doc?.file
    ? { type: doc.file.type, bytes: toBuffer(doc.file.bytes) }
    : null;
}
