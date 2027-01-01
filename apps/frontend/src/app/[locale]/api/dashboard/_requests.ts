import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  isImageFile,
  isUploadOfSubmit,
} from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  countRequests,
  type StoredRequest,
  takesFiles,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import { customerIdsOf } from "@com.synergy/frontend-backend-dashboard/requests/requestPeople";
import {
  findRequest,
  RequestProblem,
  requestsOf,
} from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import {
  askedView,
  maySee,
  officeView,
  type RequestReader,
  visibleRequests,
} from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import { isFileUsed } from "@com.synergy/frontend-backend-dashboard/storage/fileRemoval";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { json } from "./_auth";
import { NO_ORDER_RIGHT, openOrder, type OrderGate } from "./_order";
import { failed, forbidden, notFound } from "./_submitWrite";

/**
 * „Fehlendes anfordern“: everybody in the project may ask for what is about
 * them; what each of them sees is decided in requests/requestView.ts.
 */
export const openRequests = (
  req: NextRequest,
  submitId: string,
  otherIds: string[] = []
) =>
  openOrder(
    req,
    submitId,
    "customerRequests",
    ["office", "crew", "customer", "guest"],
    otherIds
  );

export async function openRequestsToManage(
  req: NextRequest,
  submitId: string,
  otherIds: string[] = []
): Promise<OrderGate | { error: Response }> {
  const gate = await openOrder(
    req,
    submitId,
    "customerRequests",
    ["office"],
    otherIds
  );
  if ("error" in gate || gate.mayManage) return gate;
  return { error: forbidden(NO_ORDER_RIGHT) };
}

export const readerIn = ({ role, ctx }: OrderGate): RequestReader => ({
  role,
  dbUserId: ctx.dbUserId,
});

/** One request this person may see. Another one does not exist for them. */
export async function openRequest(
  req: NextRequest,
  params: { id: string; requestId: string }
): Promise<
  | { gate: OrderGate; reader: RequestReader; request: StoredRequest }
  | { error: Response }
> {
  if (!isValidObjectId(params.requestId)) return { error: notFound() };
  const gate = await openRequests(req, params.id, [params.requestId]);
  if ("error" in gate) return gate;
  const reader = readerIn(gate);
  const request = await findRequest(gate.submitId, params.requestId);
  return request && maySee(request, reader)
    ? { gate, reader, request }
    : { error: notFound() };
}

export const requestFailed = (error: unknown): Response =>
  error instanceof RequestProblem
    ? json({ success: false, error: error.message }, error.status)
    : failed(error);

/** Uploaded to this very project, and a picture where one was asked for. */
export const fitsInto = (
  request: Pick<StoredRequest, "kind">,
  submitId: string,
  file: { name: string; filePath: string; type?: string | null }
): boolean =>
  takesFiles(request.kind) &&
  isUploadOfSubmit(file.filePath, submitId) &&
  (request.kind !== "photo" || isImageFile(file));

/**
 * A file that hangs somewhere in the project already is not for naming here:
 * it would be theirs to open, and to take away again.
 */
export async function isFreeFor(
  { answer, drafts }: StoredRequest,
  { dbUserId }: RequestReader,
  filePath: string
): Promise<boolean> {
  const own = [
    ...(answer?.files ?? []),
    ...drafts.filter(({ byUserId }) => byUserId === dbUserId),
  ];
  return (
    own.some((file) => file.filePath === filePath) ||
    !(await isFileUsed(filePath))
  );
}
export const FILE_TAKEN =
  "Diese Datei liegt schon im Projekt. Bitte noch einmal vom Gerät auswählen.";

export const customersIn = ({ submitId, submit }: OrderGate) =>
  customerIdsOf(submitId, submit.emailAddress);

async function namesOf(
  requests: readonly StoredRequest[]
): Promise<(userId: string | null) => string> {
  const ids = Array.from(
    new Set(
      requests.flatMap(({ toUserId, history }) => [
        ...(toUserId ? [toUserId] : []),
        ...history.flatMap(({ byUserId }) => byUserId ?? []),
      ])
    )
  ).filter((id) => isValidObjectId(id));
  const users = ids.length
    ? await User.find(
        { _id: { $in: ids } },
        "firstName lastName emailAddress"
      ).lean<{ _id: unknown }[]>()
    : [];
  const names = new Map(
    users.map((user) => [String(user._id), personLabel(user as never)])
  );
  return (userId) => (userId ? (names.get(userId) ?? "") : "");
}

/** What this person gets to see of everything that was asked for. */
export async function requestsFor(gate: OrderGate) {
  const reader = readerIn(gate);
  const today = todayInVienna();
  const all = await requestsOf(gate.submitId);
  const requests = visibleRequests(all, reader);
  const hasPhotoCheck = await isFeatureOn("requestPhotoCheck");
  if (gate.role !== "office") {
    return {
      isOffice: false as const,
      hasPhotoCheck,
      requests: requests.map((request) => askedView(request, reader, today)),
    };
  }
  const [nameOf, { daysToAnswer }, mayReserve] = await Promise.all([
    namesOf(requests),
    featureConfig("customerRequests"),
    isFeatureOn("bookingHold"),
  ]);
  return {
    isOffice: true as const,
    hasPhotoCheck,
    mayManage: gate.mayManage,
    mayReserve,
    daysToAnswer,
    count: countRequests(all),
    requests: requests.map((request) =>
      officeView(request, reader, today, nameOf)
    ),
  };
}
export type RequestsAnswer = Awaited<ReturnType<typeof requestsFor>>;

export const answerWithRequests = async (
  gate: OrderGate,
  more: Record<string, unknown> = {},
  status = 200
): Promise<Response> =>
  json(
    { success: true, data: { ...(await requestsFor(gate)), ...more } },
    status
  );
