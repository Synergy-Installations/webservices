/**
 * Who sees a request, and what of it. Whoever has to answer gets what was
 * asked, their own answer and why it is needed again: never who asked, how
 * often somebody was reminded or what happened in between. Pure.
 */
import type { OrderRole } from "../auth/access";
import {
  byNeed,
  isLate,
  isOpen,
  mayAnswer,
  type PhotoHint,
  type RequestKind,
  type RequestOrigin,
  type RequestState,
  type RequestStep,
  type RequestTo,
  type StoredRequest,
} from "./request";

export interface RequestReader {
  role: OrderRole;
  /** Mongo `User._id` */
  dbUserId: string;
}

/** Has this person to answer it? The office looks on, it is not asked. */
export function isAsked(
  request: Pick<StoredRequest, "to" | "toUserId">,
  { role, dbUserId }: RequestReader
): boolean {
  if (request.to === "person") return request.toUserId === dbUserId;
  return request.to === role;
}

export const maySee = (
  request: Pick<StoredRequest, "to" | "toUserId">,
  reader: RequestReader
): boolean => reader.role === "office" || isAsked(request, reader);

export interface ShownFile {
  name: string;
  filePath: string;
  type: string;
  hint: PhotoHint | null;
}

export interface AskedRequest {
  _id: string;
  kind: RequestKind;
  title: string;
  hint: string;
  hasPicture: boolean;
  options: string[];
  unit: string;
  days: string[];
  reserves: boolean;
  dueDate: string | null;
  isRequired: boolean;
  state: RequestState;
  isLate: boolean;
  /** Only while it is needed again. */
  reason: string;
  answer: { text: string; files: ShownFile[]; at: string } | null;
  /** Somebody else of the team has done it; what it is, stays with them. */
  isByOthers: boolean;
  /** Uploaded by this person, but not handed over. */
  drafts: ShownFile[];
  /** May this person hand something over, or replace it? */
  mayAnswer: boolean;
  revision: number;
}

export interface OfficeRequest extends AskedRequest {
  to: RequestTo;
  toUserId: string | null;
  /** Name of the person, if it is one. */
  toName: string;
  origin: RequestOrigin;
  originKey: string;
  askedOn: string;
  reminders: number;
  remindedOn: string | null;
  isGivenUp: boolean;
  history: {
    what: RequestStep;
    at: string;
    who: string;
    text: string;
    files: number;
  }[];
}

const shown = ({
  name,
  filePath,
  type,
  hint,
}: {
  name: string;
  filePath: string;
  type?: string;
  hint?: PhotoHint | null;
}): ShownFile => ({
  name,
  filePath,
  type: type ?? "",
  hint: hint ? { isFine: hint.isFine, text: hint.text } : null,
});

/**
 * Files are for the office and for who sent them; everybody else needs the
 * folder they went into. The people of one customer act for each other.
 */
const isOwnAnswer = (
  { answer }: Pick<StoredRequest, "answer">,
  { role, dbUserId }: RequestReader
): boolean => role === "customer" || answer?.byUserId === dbUserId;

/** Replacing is up to who sent it. */
export const mayHandOver = (
  request: StoredRequest,
  reader: RequestReader
): boolean =>
  isAsked(request, reader) &&
  (isOpen(request.state) ||
    (mayAnswer(request.state) && isOwnAnswer(request, reader)));

const iso = (value: Date | string): string => new Date(value).toISOString();

export function askedView(
  request: StoredRequest,
  reader: RequestReader,
  today: string
): AskedRequest {
  const { state } = request;
  const isOwn = reader.role === "office" || isOwnAnswer(request, reader);
  const answer = isOwn ? request.answer : null;
  return {
    _id: request._id,
    kind: request.kind,
    title: request.title,
    hint: request.hint,
    hasPicture: !!request.picture,
    options: request.options,
    unit: request.unit,
    days: request.days,
    reserves: request.reserves,
    dueDate: request.dueDate,
    isRequired: request.isRequired,
    state,
    isLate: isLate(request, today),
    reason: state === "again" ? request.reason : "",
    answer: answer && {
      text: answer.text,
      files: answer.files.map(shown),
      at: iso(answer.at),
    },
    isByOthers: !!request.answer && !isOwn,
    drafts: request.drafts
      .filter(({ byUserId }) => byUserId === reader.dbUserId)
      .map(shown),
    mayAnswer: mayHandOver(request, reader),
    revision: request.revision,
  };
}

export const officeView = (
  request: StoredRequest,
  reader: RequestReader,
  today: string,
  nameOf: (userId: string | null) => string
): OfficeRequest => ({
  ...askedView(request, reader, today),
  reason: request.reason,
  to: request.to,
  toUserId: request.toUserId,
  toName: request.toUserId ? nameOf(request.toUserId) : "",
  origin: request.origin,
  originKey: request.originKey,
  askedOn: request.askedOn,
  reminders: request.reminders,
  remindedOn: request.remindedOn,
  isGivenUp: !!request.gaveUpOn && isOpen(request.state),
  history: request.history.map(({ what, at, byUserId, text, files }) => ({
    what,
    at: iso(at),
    who: nameOf(byUserId),
    text,
    files,
  })),
});

/** What somebody gets to see of a project: withdrawn is gone for the asked. */
export const visibleRequests = (
  requests: readonly StoredRequest[],
  reader: RequestReader
): StoredRequest[] =>
  requests
    .filter(
      (request) =>
        maySee(request, reader) &&
        (reader.role === "office" || request.state !== "withdrawn")
    )
    .sort(byNeed);
