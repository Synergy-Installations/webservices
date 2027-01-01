/**
 * Files given to the assistant that do not hang anywhere yet: only the person
 * who has uploaded them sees them. What nobody sorts goes after a month, as
 * the page says beside them. Server only.
 */
import AssistantUpload from "../../db/models/assistantUpload";
import { readProjectFiles } from "../../documents/projectFileStore";
import { DAY_MS } from "../../rateLimit/window";
import { askForRemoval } from "../../storage/fileRemoval";
import type { ChatPlace } from "../chatStore";
import type { FileBlock } from "../files";
import { readFileKey } from "./fileRef";

const UPLOADING_MS = DAY_MS;
/** So long a file may wait to be sorted. */
const WAITING_MS = 30 * DAY_MS;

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
  /** Only while it waits. */
  sortBefore?: Date | null;
}

/** Answer of GET /api/dashboard/assistant/files. */
export interface WaitingFiles {
  files: (Pick<WaitingFile, "id" | "name" | "size"> & {
    /** ISO: it goes then, if nobody sorts it. Null: it stays. */
    goesAt: string | null;
  })[];
  /** There is a place this person may put files. */
  mayUpload: boolean;
}

type Stored = Omit<WaitingFile, "id"> & { _id: unknown };

const shape = ({
  _id,
  name,
  filePath,
  size,
  type,
  sortBefore,
}: Stored): WaitingFile => ({
  id: String(_id),
  name,
  filePath,
  size,
  type,
  sortBefore: sortBefore ?? null,
});

const FIELDS = "name filePath size type sortBefore";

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
    {
      $set: {
        state: "open",
        expiresAt: null,
        sortBefore: new Date(Date.now() + WAITING_MS),
      },
    }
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
          sortBefore: null,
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

/**
 * For the hourly task: what nobody has sorted in time goes, with its file.
 * How many that were.
 */
export async function dropUnsorted(now: number = Date.now()): Promise<number> {
  const late = await AssistantUpload.find(
    { state: "open", sortBefore: { $ne: null, $lte: new Date(now) } },
    "submitId ownerId"
  ).lean<{ submitId: unknown; ownerId: unknown }[]>();
  const places = new Map(
    late.map(({ submitId, ownerId }): [string, UploadPlace] => [
      `${submitId} ${ownerId}`,
      { submitId: String(submitId), ownerId: String(ownerId) },
    ])
  );
  let dropped = 0;
  for (const place of Array.from(places.values())) {
    // What hangs somewhere by now is no longer among them.
    for (const { id, sortBefore } of await waitingFiles(place)) {
      if (!sortBefore || new Date(sortBefore).getTime() > now) continue;
      await discardUpload(place, id);
      dropped += 1;
    }
  }
  return dropped;
}

/**
 * For the hourly task: entries of sorted files stay as long as the
 * conversation may. Those from before would still go after two months.
 */
export async function keepPlaced(): Promise<void> {
  await AssistantUpload.updateMany(
    { state: "placed", expiresAt: { $ne: null } },
    { $set: { expiresAt: null } }
  );
}

/** `id`s of files in a conversation that are no longer there. */
export async function missingUploads(
  { ownerId, submitId }: ChatPlace,
  files: readonly FileBlock[]
): Promise<string[]> {
  const uploads = files.flatMap(({ id }) => {
    const ref = readFileKey(id);
    return ref?.kind === "upload" ? [{ id, entry: ref.itemId }] : [];
  });
  if (!uploads.length) return [];
  const known = submitId
    ? await AssistantUpload.find(
        { _id: { $in: uploads.map(({ entry }) => entry) }, ownerId, submitId },
        "filePath state"
      ).lean<{ _id: unknown; filePath: string; state: string }[]>()
    : [];
  const inProject = new Set(
    known.some(({ state }) => state === "placed")
      ? (await readProjectFiles(submitId!)).map(({ filePath }) => filePath)
      : []
  );
  const there = new Set(
    known
      .filter(
        ({ state, filePath }) => state !== "placed" || inProject.has(filePath)
      )
      .map(({ _id }) => String(_id))
  );
  return uploads.filter(({ entry }) => !there.has(entry)).map(({ id }) => id);
}
