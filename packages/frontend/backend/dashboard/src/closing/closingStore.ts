/** Reads and stores the closing of an Anfrage. Server only. */
import { Types } from "mongoose";
import InvoiceModel from "../db/models/invoice";
import ProjectClosing, {
  ProjectClosingInterface,
} from "../db/models/projectClosing";
import { dbConnect } from "../db/utils/mongodb";
import { inTransaction } from "../db/utils/inTransaction";
import { ClosingEntry, closedSince } from "./closing";
import type { ComparisonDecision } from "./comparison";

/** A sentence for the user, with the status of the answer. */
export class ClosingError extends Error {
  constructor(
    message: string,
    readonly status = 409
  ) {
    super(message);
    this.name = "ClosingError";
  }
}

const CHANGED = () =>
  new ClosingError(
    "Das hat inzwischen jemand geändert. Bitte die Seite neu laden."
  );

export interface StoredClosing {
  entries: ClosingEntry[];
  decisions: ComparisonDecision[];
  revision: number;
}

export async function readClosing(submitId: string): Promise<StoredClosing> {
  await dbConnect();
  const stored = await ProjectClosing.findOne({
    submitId,
  }).lean<ProjectClosingInterface>();
  return {
    entries: (stored?.entries ?? []).map((entry) => ({
      action: entry.action,
      at: entry.at,
      by: entry.by,
      reason: entry.reason ?? "",
      missing: entry.missing ?? [],
    })),
    decisions: (stored?.decisions ?? []).map((decision) => ({
      key: decision.key,
      choice: decision.choice,
      reason: decision.reason,
      basis: decision.basis,
      by: decision.by,
      at: decision.at,
    })),
    revision: stored?.revision ?? 0,
  };
}

/** The document has to be there before a transaction writes it. */
async function ensure(submitId: string): Promise<void> {
  try {
    await ProjectClosing.updateOne(
      { submitId },
      { $setOnInsert: { submitId, entries: [], decisions: [], revision: 0 } },
      { upsert: true }
    );
  } catch (error) {
    // Two people at the same moment: now it is there.
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
  }
}

/** The last invoice of a project (Rechnung, Schlussrechnung) that counts. */
export const LAST_INVOICE = {
  "release.state": "released",
  cancelledBy: null,
  "content.kind": { $in: ["full", "final"] },
} as const;

/**
 * Closes or opens the project. Refused if somebody else was faster, or if it
 * should be opened while its last invoice counts: that has to be cancelled
 * first. Releasing an invoice writes this document too (invoiceStore.ts), so
 * both cannot happen at the same moment.
 */
export async function addClosingEntry(
  submitId: string,
  revision: number,
  entry: ClosingEntry
): Promise<void> {
  await dbConnect();
  await ensure(submitId);
  await inTransaction(async (session) => {
    if (entry.action === "reopen") {
      const invoice = await InvoiceModel.findOne(
        { submitId, ...LAST_INVOICE },
        "number"
      )
        .session(session)
        .lean<{ number: string | null }>();
      if (invoice) {
        throw new ClosingError(
          `Die Rechnung ${invoice.number} ist schon freigegeben. Zum Öffnen bitte zuerst stornieren.`
        );
      }
    }
    const { matchedCount } = await ProjectClosing.updateOne(
      { submitId, revision },
      {
        $push: { entries: entry },
        $set: { closedAt: entry.action === "close" ? entry.at : null },
        $inc: { revision: 1 },
      },
      { session, runValidators: true }
    );
    if (!matchedCount) throw CHANGED();
  });
}

/** Stores these decisions; others of the same project stay. */
export async function saveDecisions(
  submitId: string,
  decisions: readonly ComparisonDecision[]
): Promise<void> {
  await dbConnect();
  await ensure(submitId);
  // Two people may decide about two rows: try again with what is there now.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const before = await readClosing(submitId);
    if (closedSince(before.entries)) {
      const invoice = await InvoiceModel.exists({
        submitId: new Types.ObjectId(submitId),
        ...LAST_INVOICE,
      });
      if (invoice) {
        throw new ClosingError(
          "Die Rechnung ist schon freigegeben. Daran ändert sich nichts mehr."
        );
      }
    }
    const keys = new Set(decisions.map(({ key }) => key));
    const { matchedCount } = await ProjectClosing.updateOne(
      { submitId, revision: before.revision },
      {
        $set: {
          decisions: [
            ...before.decisions.filter(({ key }) => !keys.has(key)),
            ...decisions,
          ],
        },
        $inc: { revision: 1 },
      },
      { runValidators: true }
    );
    if (matchedCount) return;
  }
  throw CHANGED();
}
