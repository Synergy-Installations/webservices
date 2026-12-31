/**
 * Files given to the assistant that do not hang anywhere yet: only the person
 * who has uploaded them sees them, and none is lost until it is sorted or
 * discarded. Server only.
 */
import AssistantUpload from "../../db/models/assistantUpload";
import { readProjectFiles } from "../../documents/projectFileStore";
import { askForRemoval } from "../../storage/fileRemoval";

const DAY_MS = 24 * 60 * 60 * 1000;
const UPLOADING_MS = DAY_MS;
/** Longer than a conversation is kept. */
const PLACED_MS = 60 * DAY_MS;

/** So many may wait in one Anfrage. */
export const MAX_WAITING = 50;

/** Whose files, in which Anfrage. */
export interface UploadPlace {
  submitId: string;
  /** Mongo `User._id`. */
  ownerId: string;
}

export interface WaitingFile {
  id: string;
  name: string;
  filePath: string;
  size: number;
  type: string;
}

/** Answer of GET /api/dashboard/assistant/files. */
export interface WaitingFiles {
  files: Pick<WaitingFile, "id" | "name" | "size">[];
  /** There is a place this person may put files. */
  mayUpload: boolean;
}

type Stored = Omit<WaitingFile, "id"> & { _id: unknown };

const shape = ({ _id, name, filePath, size, type }: Stored): WaitingFile => ({
  id: String(_id),
  name,
  filePath,
  size,
  type,
});

const FIELDS = "name filePath size type";

/** Before the browser sends the file; its path is ours, not the browser's. */
export async function startUpload(
  { submitId, ownerId }: UploadPlace,
  file: Omit<WaitingFile, "id">
): Promise<string> {
  const { _id } = await AssistantUpload.create({
    submitId,
    ownerId,
    ...file,
    state: "uploading",
    expiresAt: new Date(Date.now() + UPLOADING_MS),
  });
  return String(_id);
}

/** The file has arrived. False if there is no such upload. */
export async function finishUpload(
  place: UploadPlace,
  id: string
): Promise<boolean> {
  const { matchedCount } = await AssistantUpload.updateOne(
    { _id: id, ...place, state: "uploading" },
    { $set: { state: "open", expiresAt: null } }
  );
  return matchedCount > 0;
}

/**
 * What still waits, the oldest first. Files that hang somewhere by now, no
 * matter who has put them there, are no longer among them.
 */
export async function waitingFiles(place: UploadPlace): Promise<WaitingFile[]> {
  const waiting = (
    await AssistantUpload.find({ ...place, state: "open" }, FIELDS)
      .sort({ createdAt: 1, _id: 1 })
      .lean<Stored[]>()
  ).map(shape);
  if (!waiting.length) return [];
  const known = new Set(
    (await readProjectFiles(place.submitId)).map(({ filePath }) => filePath)
  );
  const placed = waiting.filter(({ filePath }) => known.has(filePath));
  if (placed.length) {
    await AssistantUpload.updateMany(
      { _id: { $in: placed.map(({ id }) => id) }, ...place },
      {
        $set: {
          state: "placed",
          expiresAt: new Date(Date.now() + PLACED_MS),
        },
      }
    );
  }
  return waiting.filter(({ filePath }) => !known.has(filePath));
}

/** One file of this person, also after it was sorted. */
export async function findUpload(
  place: UploadPlace,
  id: string
): Promise<WaitingFile | null> {
  const upload = await AssistantUpload.findOne(
    { _id: id, ...place, state: { $ne: "uploading" } },
    FIELDS
  ).lean<Stored>();
  return upload && shape(upload);
}

/**
 * „Verwerfen“, or an upload that has failed. A file that hangs somewhere stays
 * there.
 */
export const discardUpload = async (
  place: UploadPlace,
  id: string
): Promise<void> => {
  const upload = await AssistantUpload.findOneAndDelete({
    _id: id,
    ...place,
    state: { $ne: "placed" },
  })
    .select("filePath")
    .lean<{ filePath: string }>();
  // What hangs somewhere by now is still used and stays.
  if (upload) await askForRemoval([upload.filePath]);
};
