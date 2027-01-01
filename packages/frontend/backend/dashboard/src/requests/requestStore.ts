/**
 * „Anforderungen“ in the database, in the company of the frame. Every change
 * asks for the state it is made from, so two clicks count once. What has to
 * be told to whom is in requestNotices.ts. Server only.
 */
import { Types } from "mongoose";
import ProjectClosing from "../db/models/projectClosing";
import ProjectRequest, {
  type ProjectRequestInterface,
} from "../db/models/projectRequest";
import { emitEvent } from "../platform/events";
import { todayInVienna } from "../platform/inputs";
import { askForRemoval } from "../storage/fileRemoval";
import {
  countRequests,
  type DraftFile,
  isComplete,
  isSameAnswer,
  isThere,
  mayAnswer,
  type PhotoHint,
  REQUEST_LIMITS,
  type RequestAnswer,
  type RequestCount,
  type RequestEntry,
  type RequestInput,
  type RequestStep,
  sameTitle,
  type StoredRequest,
} from "./request";
import { placeFiles, takeFilesBack } from "./requestFolder";

/** A sentence for the person who clicked. */
export class RequestProblem extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 409
  ) {
    super(message);
    this.name = "RequestProblem";
  }
}

const GONE = "Das wird nicht mehr gebraucht.";
const CHANGED =
  "Das hat sich gerade geändert. Bitte die Seite neu laden und noch einmal ansehen.";
const ACCEPTED = "Das ist schon angenommen.";

const idOf = (value: unknown): string | null => (value ? String(value) : null);

export const asRequest = (doc: ProjectRequestInterface): StoredRequest => ({
  _id: String(doc._id),
  submitId: String(doc.submitId),
  kind: doc.kind,
  title: doc.title,
  hint: doc.hint ?? "",
  picture: doc.picture ?? "",
  options: [...(doc.options ?? [])],
  unit: doc.unit ?? "",
  days: [...(doc.days ?? [])],
  reserves: !!doc.reserves,
  dueDate: doc.dueDate ?? null,
  isRequired: doc.isRequired !== false,
  to: doc.to,
  toUserId: idOf(doc.toUserId),
  vaultId: idOf(doc.vaultId),
  origin: doc.origin,
  originKey: doc.originKey ?? "",
  clientId: doc.clientId ?? "",
  state: doc.state,
  reason: doc.reason ?? "",
  answer: doc.answer
    ? { ...doc.answer, files: [...(doc.answer.files ?? [])] }
    : null,
  drafts: [...(doc.drafts ?? [])],
  history: [...(doc.history ?? [])],
  createdByUserId: idOf(doc.createdByUserId),
  createdAt: doc.createdAt,
  askedOn: doc.askedOn,
  reminders: doc.reminders ?? 0,
  remindedOn: doc.remindedOn ?? null,
  gaveUpOn: doc.gaveUpOn ?? null,
  overdueFor: doc.overdueFor ?? null,
  revision: doc.revision ?? 0,
});

export async function requestsOf(submitId: string): Promise<StoredRequest[]> {
  const docs = await ProjectRequest.find({ submitId })
    .sort({ createdAt: 1, _id: 1 })
    .lean<ProjectRequestInterface[]>();
  return docs.map(asRequest);
}

export async function findRequest(
  submitId: string,
  requestId: string
): Promise<StoredRequest | null> {
  const doc = await ProjectRequest.findOne({
    _id: requestId,
    submitId,
  }).lean<ProjectRequestInterface>();
  return doc && asRequest(doc);
}

/** When projects were closed; those that are going on are missing here. */
export async function closingTimes(
  submitIds: readonly string[]
): Promise<Map<string, Date>> {
  const closed = await ProjectClosing.find(
    { submitId: { $in: submitIds }, closedAt: { $ne: null } },
    "submitId closedAt"
  ).lean<{ submitId: unknown; closedAt: Date }[]>();
  return new Map(
    closed.map(({ submitId, closedAt }) => [String(submitId), closedAt])
  );
}

/** „3 von 5 da“, for a list of projects. */
export async function requestCounts(
  submitIds: readonly string[]
): Promise<Map<string, RequestCount>> {
  const docs = await ProjectRequest.find(
    { submitId: { $in: submitIds.map((id) => new Types.ObjectId(id)) } },
    "submitId state"
  ).lean<Pick<ProjectRequestInterface, "submitId" | "state">[]>();
  const states = new Map<string, Pick<StoredRequest, "state">[]>();
  for (const { submitId, state } of docs) {
    const key = String(submitId);
    states.set(key, [...(states.get(key) ?? []), { state }]);
  }
  return new Map(
    Array.from(states, ([key, entries]) => [key, countRequests(entries)])
  );
}

const entry = (
  what: RequestStep,
  byUserId: string | null,
  about: Partial<Pick<RequestEntry, "text" | "files">> = {}
): RequestEntry => ({
  what,
  at: new Date(),
  byUserId,
  text: "",
  files: 0,
  ...about,
});

/** Only the newest steps stay; nobody replaces a photo a hundred times. */
const note = (added: RequestEntry) => ({
  history: { $each: [added], $slice: -REQUEST_LIMITS.history },
});

// --- Asking ---------------------------------------------------------------

/**
 * Asks for these things. What is asked for already, by the same requirement
 * of a service or the same rule, is left out: the answer says which are new.
 */
export async function createRequests(
  submitId: string,
  inputs: readonly RequestInput[],
  byUserId: string | null
): Promise<StoredRequest[]> {
  const before = await requestsOf(submitId);
  const live = before.filter(({ state }) => state !== "withdrawn");
  const isKnown = (input: RequestInput, others: readonly RequestInput[]) =>
    others.some(
      (other) =>
        (!!input.clientId && other.clientId === input.clientId) ||
        (!!input.originKey &&
          other.to === input.to &&
          (other.originKey === input.originKey ||
            sameTitle(other.title, input.title)))
    );
  // Sent again after a lost answer, also if it was taken back meanwhile.
  const isSentAgain = ({ clientId }: RequestInput) =>
    !!clientId && before.some((other) => other.clientId === clientId);
  const wanted = inputs.filter(
    (input, index) =>
      !isSentAgain(input) &&
      !isKnown(input, [...live, ...inputs.slice(0, index)])
  );
  if (live.length + wanted.length > REQUEST_LIMITS.perProject) {
    throw new RequestProblem("In diesem Projekt ist schon zu viel offen.", 400);
  }
  const today = todayInVienna();
  const made: StoredRequest[] = [];
  for (const input of wanted) {
    try {
      const doc = await ProjectRequest.create({
        ...input,
        submitId,
        state: "open",
        createdByUserId: byUserId,
        askedOn: today,
        history: [entry("created", byUserId)],
      });
      made.push(
        asRequest(doc.toObject() as unknown as ProjectRequestInterface)
      );
    } catch (error) {
      // Twice at the same moment: the other one is there.
      if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
    }
  }
  for (const { _id } of made) {
    await emitEvent("requestCreated", { submitId, byUserId, requestId: _id });
  }
  return made;
}

/** Nothing required is missing any more: once, when the last one is there. */
async function tellIfComplete(
  request: Pick<StoredRequest, "_id" | "submitId">,
  byUserId: string | null,
  wasThere: boolean
): Promise<void> {
  if (wasThere || !isComplete(await requestsOf(request.submitId))) return;
  await emitEvent("requestsComplete", {
    submitId: request.submitId,
    byUserId,
    requestId: request._id,
  });
}

// --- Handing over -----------------------------------------------------------

/**
 * A file that is stored and waits until somebody hands it over. Stays over a
 * closed page or a lost connection.
 */
export async function addDraft(
  request: StoredRequest,
  file: DraftFile
): Promise<StoredRequest> {
  const doc = await ProjectRequest.findOneAndUpdate(
    {
      _id: request._id,
      submitId: request.submitId,
      state: { $in: ["open", "again", "answered"] },
      "drafts.filePath": { $ne: file.filePath },
    },
    { $push: { drafts: file } },
    { new: true }
  ).lean<ProjectRequestInterface>();
  if (doc) {
    const next = asRequest(doc);
    const own = next.drafts.filter(
      ({ byUserId }) => byUserId === file.byUserId
    );
    if (own.length <= REQUEST_LIMITS.files) return next;
    await dropDraft(next, file.filePath, file.byUserId);
    throw new RequestProblem(
      `Bitte höchstens ${REQUEST_LIMITS.files} Dateien.`,
      400
    );
  }
  const now = await findRequest(request.submitId, request._id);
  if (now?.drafts.some(({ filePath }) => filePath === file.filePath)) {
    return now;
  }
  // Nobody needs it any more, e.g. withdrawn while it was uploading.
  await askForRemoval([file.filePath]);
  throw new RequestProblem(now?.state === "accepted" ? ACCEPTED : GONE);
}

/** Takes an own file away that is not handed over yet. */
export async function dropDraft(
  request: StoredRequest,
  filePath: string,
  byUserId: string
): Promise<StoredRequest> {
  const isOwn = request.drafts.some(
    (draft) => draft.filePath === filePath && draft.byUserId === byUserId
  );
  if (!isOwn) return request;
  const isHandedOver = request.answer?.files.some(
    (file) => file.filePath === filePath
  );
  if (!isHandedOver) await askForRemoval([filePath]);
  const doc = await ProjectRequest.findOneAndUpdate(
    { _id: request._id, submitId: request.submitId },
    { $pull: { drafts: { filePath, byUserId } } },
    { new: true }
  ).lean<ProjectRequestInterface>();
  if (!doc) throw new RequestProblem(GONE, 404);
  return asRequest(doc);
}

/** What the look at a photo said. */
export async function noteHint(
  request: StoredRequest,
  filePath: string,
  hint: PhotoHint
): Promise<void> {
  const where = { _id: request._id, submitId: request.submitId };
  await ProjectRequest.updateOne(
    { ...where, "drafts.filePath": filePath },
    { $set: { "drafts.$.hint": hint } }
  );
}

/**
 * Hands the answer over. The request comes first, in one step; the files go
 * into their folder after that and again with the next change if something
 * goes wrong on the way.
 */
export async function deliver(
  request: StoredRequest,
  given: Pick<RequestAnswer, "text" | "files">,
  {
    byUserId,
    customerIds,
  }: { byUserId: string; customerIds: readonly string[] }
): Promise<StoredRequest> {
  if (!mayAnswer(request.state)) {
    throw new RequestProblem(request.state === "accepted" ? ACCEPTED : GONE);
  }
  // A second click: it is there already.
  if (request.state === "answered" && isSameAnswer(request.answer, given)) {
    await placeFiles(request, customerIds);
    return request;
  }
  const wasThere = isThere(request.state);
  const answer: RequestAnswer = { ...given, at: new Date(), byUserId };
  const doc = await ProjectRequest.findOneAndUpdate(
    {
      _id: request._id,
      submitId: request.submitId,
      state: request.state,
      revision: request.revision,
    },
    {
      $set: { state: "answered", reason: "", answer, gaveUpOn: null },
      // What others have uploaded for it stays with them.
      $pull: { drafts: { byUserId } },
      $push: note(
        entry(wasThere ? "replaced" : "answered", byUserId, {
          text: given.text,
          files: given.files.length,
        })
      ),
      $inc: { revision: 1 },
    },
    { new: true }
  ).lean<ProjectRequestInterface>();
  if (!doc) {
    const now = await findRequest(request.submitId, request._id);
    // Twice at the same moment.
    if (now?.state === "answered" && isSameAnswer(now.answer, given)) {
      return now;
    }
    if (now && mayAnswer(now.state)) throw new RequestProblem(CHANGED);
    await discard(request, given.files, now);
    throw new RequestProblem(now?.state === "accepted" ? ACCEPTED : GONE);
  }
  const next = asRequest(doc);
  await placeFiles(next, customerIds);
  await discard(
    request,
    [
      ...(request.answer?.files ?? []),
      ...request.drafts.filter((draft) => draft.byUserId === byUserId),
    ],
    next
  );
  await emitEvent("requestAnswered", {
    submitId: next.submitId,
    byUserId,
    requestId: next._id,
  });
  await tellIfComplete(next, byUserId, wasThere);
  return next;
}

/** Files that are no longer part of the answer, or never became one. */
async function discard(
  request: StoredRequest,
  files: readonly { filePath: string }[],
  now: StoredRequest | null
): Promise<void> {
  const kept = new Set(now?.answer?.files.map(({ filePath }) => filePath));
  await takeFilesBack(
    request,
    files.map(({ filePath }) => filePath).filter((path) => !kept.has(path))
  );
}

// --- What the office decides --------------------------------------------------

async function change(
  request: StoredRequest,
  from: readonly StoredRequest["state"][],
  set: Partial<StoredRequest>,
  added: RequestEntry
): Promise<StoredRequest> {
  const doc = await ProjectRequest.findOneAndUpdate(
    {
      _id: request._id,
      submitId: request.submitId,
      state: { $in: from },
      revision: request.revision,
    },
    { $set: set, $push: note(added), $inc: { revision: 1 } },
    { new: true }
  ).lean<ProjectRequestInterface>();
  if (!doc) throw new RequestProblem(CHANGED);
  return asRequest(doc);
}

export async function accept(
  request: StoredRequest,
  byUserId: string,
  customerIds: readonly string[]
): Promise<StoredRequest> {
  if (request.state === "accepted") return request;
  if (request.state !== "answered") {
    throw new RequestProblem("Es ist noch nichts da.", 400);
  }
  const next = await change(
    request,
    ["answered"],
    { state: "accepted", reason: "" },
    entry("accepted", byUserId)
  );
  // If that did not work when it was handed over.
  await placeFiles(next, customerIds);
  await emitEvent("requestAccepted", {
    submitId: next.submitId,
    byUserId,
    requestId: next._id,
  });
  return next;
}

/** „Nochmal nötig“: with a reason the other side reads, and a new deadline. */
export async function askAgain(
  request: StoredRequest,
  { reason, dueDate }: { reason: string; dueDate: string | null },
  byUserId: string
): Promise<StoredRequest> {
  if (!reason) {
    throw new RequestProblem("Bitte schreiben, was noch fehlt.", 400);
  }
  if (!isThere(request.state)) {
    throw new RequestProblem("Es ist noch nichts da.", 400);
  }
  const today = todayInVienna();
  const isOver = !!request.dueDate && request.dueDate < today;
  return change(
    request,
    ["answered", "accepted"],
    {
      state: "again",
      reason: reason.slice(0, REQUEST_LIMITS.reason),
      dueDate: dueDate ?? (isOver ? null : request.dueDate),
      askedOn: today,
      reminders: 0,
      remindedOn: null,
      gaveUpOn: null,
      overdueFor: null,
    },
    entry("again", byUserId, { text: reason })
  );
}

export async function withdraw(
  request: StoredRequest,
  byUserId: string
): Promise<StoredRequest> {
  if (request.state === "withdrawn") return request;
  if (request.state === "accepted") throw new RequestProblem(ACCEPTED);
  const next = await change(
    request,
    ["open", "again", "answered"],
    { state: "withdrawn", reason: "", drafts: [] },
    entry("withdrawn", byUserId)
  );
  await discard(request, request.drafts, next);
  // What was handed over stays in the folder: it belongs to the project.
  await tellIfComplete(next, byUserId, isThere(request.state));
  return next;
}

export async function setDeadline(
  request: StoredRequest,
  dueDate: string | null
): Promise<StoredRequest> {
  const doc = await ProjectRequest.findOneAndUpdate(
    {
      _id: request._id,
      submitId: request.submitId,
      state: { $in: ["open", "again"] },
    },
    {
      $set: { dueDate, reminders: 0, gaveUpOn: null, overdueFor: null },
      $inc: { revision: 1 },
    },
    { new: true }
  ).lean<ProjectRequestInterface>();
  if (!doc) throw new RequestProblem(CHANGED);
  return asRequest(doc);
}

/**
 * Somebody is reminded now. False: another run or a click was faster today,
 * or it is there meanwhile.
 */
export async function noteReminder(
  request: StoredRequest,
  today: string,
  /** One after the deadline counts for the limit, a click does not. */
  { counts, byUserId }: { counts: boolean; byUserId: string | null }
): Promise<boolean> {
  const { modifiedCount } = await ProjectRequest.updateOne(
    {
      _id: request._id,
      state: { $in: ["open", "again"] },
      remindedOn: { $ne: today },
    },
    {
      $set: { remindedOn: today },
      $push: note(entry("reminded", byUserId)),
      ...(counts ? { $inc: { reminders: 1 } } : {}),
    }
  );
  return modifiedCount === 1;
}

/** True only for the first one, so that it is told once. */
export async function noteOnce(
  request: StoredRequest,
  field: "gaveUpOn" | "overdueFor",
  value: string
): Promise<boolean> {
  const { modifiedCount } = await ProjectRequest.updateOne(
    {
      _id: request._id,
      state: { $in: ["open", "again"] },
      [field]: { $ne: value },
    },
    { $set: { [field]: value } }
  );
  return modifiedCount === 1;
}
