/**
 * Somebody asked to be forgotten: then the lists they came with forget them
 * as well. Their rows go; the original file goes as a whole, because nothing
 * can be cut out of it. Server only.
 */
import type { Types } from "mongoose";
import ImportEntry from "../db/models/importEntry";
import ImportPiece, {
  type ImportPieceInterface,
} from "../db/models/importPiece";
import ImportRun, { type ImportRunInterface } from "../db/models/importRun";
import { askForRemoval } from "../storage/fileRemoval";
import { TARGET_KEYS } from "./targets";

export async function forgetInImports(
  contactIds: readonly (string | Types.ObjectId)[]
): Promise<void> {
  const ids = contactIds.map(String);
  const pieces = await ImportPiece.find({
    "plan.parts.id": { $in: ids },
  }).lean<ImportPieceInterface[]>();
  for (const piece of pieces) {
    const gone = new Set(
      (piece.plan ?? [])
        .filter(({ parts }) => parts.some(({ id }) => ids.includes(id)))
        .map(({ n }) => n)
    );
    await ImportPiece.updateOne(
      { _id: piece._id },
      {
        $set: {
          rows: piece.rows.filter(({ n }) => !gone.has(n)),
          plan: piece.plan?.filter(({ n }) => !gone.has(n)) ?? null,
        },
      }
    );
    // What was made stays noted, so that the rest can be taken back.
    await ImportEntry.updateMany(
      {
        runId: piece.runId,
        key: {
          $in: Array.from(gone).flatMap((n) =>
            TARGET_KEYS.map((target) => `${piece.table}:${n}:${target}`)
          ),
        },
      },
      { $set: { name: "" } }
    );
  }
  await ImportEntry.updateMany(
    { target: "contact", docId: { $in: ids } },
    { $set: { name: "", before: null, after: null } }
  );
  const runs = await ImportRun.find(
    { _id: { $in: pieces.map(({ runId }) => runId) } },
    "files"
  ).lean<Pick<ImportRunInterface, "_id" | "files">[]>();
  for (const { _id, files } of runs) {
    await askForRemoval(files.map(({ filePath }) => filePath));
    await ImportRun.updateOne(
      { _id },
      { $set: { files: files.map((file) => ({ ...file, filePath: "" })) } }
    );
  }
}
