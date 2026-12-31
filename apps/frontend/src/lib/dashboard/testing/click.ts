/**
 * „Ausführen“ on a card, without a browser: the values the person changed go
 * into the call, and the real route of the list answers it with their login.
 */
import {
  isAllowedAction,
  PROPOSAL_ROUTES,
  type ProposalRoute,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  applyEdits,
  PROPOSAL_HEADER,
  type ProposalDraft,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { login } from "./login";
import { type Person, requestOf } from "./world";

type Module = Record<
  string,
  (
    req: Request,
    context: { params: Record<string, string> }
  ) => Promise<Response>
>;

/** Where the routes lie; what they call the ids in their address. */
const ROUTES: Record<
  ProposalRoute,
  { load: () => Promise<any>; ids: string[] }
> = {
  bookingPlan: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/montage/bookings/schedule/route"),
    ids: [],
  },
  bookingMove: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/montage/bookings/reschedule/route"),
    ids: [],
  },
  bookingChange: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/montage/bookings/[id]/route"),
    ids: ["id"],
  },
  bookingConfirm: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/montage/bookings/[id]/confirm/route"),
    ids: ["id"],
  },
  bookingCancel: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/montage/bookings/[id]/cancel/route"),
    ids: ["id"],
  },
  bookingAnswer: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/montage/bookings/[id]/response/route"),
    ids: ["id"],
  },
  customerBooking: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/booking/route"),
    ids: ["id"],
  },
  currentStep: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/route"),
    ids: ["id"],
  },
  stepPlan: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/plan/route"),
    ids: ["id", "stepId"],
  },
  stepFiles: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/route"),
    ids: ["id", "stepId"],
  },
  taskAdd: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/tasks/route"),
    ids: ["id", "stepId"],
  },
  taskChange: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/tasks/[taskId]/route"),
    ids: ["id", "stepId", "taskId"],
  },
  stepMessage: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/messages/route"),
    ids: ["id", "stepId"],
  },
  chatMessage: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/chats/[chatId]/messages/route"),
    ids: ["id", "chatId"],
  },
  workTime: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/work-times/route"),
    ids: ["id"],
  },
  extraService: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/extra-services/route"),
    ids: ["id"],
  },
  materialLines: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/material/route"),
    ids: ["id"],
  },
  submitDetails: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/manual/route"),
    ids: ["id"],
  },
  newSubmit: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/manual/route"),
    ids: [],
  },
  offerDraft: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/offers/draft/route"),
    ids: ["id"],
  },
  paperStart: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/papers/route"),
    ids: ["id"],
  },
  paperDraft: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/papers/[paperId]/draft/route"),
    ids: ["id", "paperId"],
  },
  folderFile: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/vaults/[vaultId]/assets/route"),
    ids: ["id", "vaultId"],
  },
  handoverFiles: {
    load: () =>
      import("../../../app/[locale]/api/dashboard/submits/[id]/handover/route"),
    ids: ["id"],
  },
};

/** The entry of the list a path belongs to, and the ids in it. */
function routeOf(method: string, path: string) {
  for (const key of Object.keys(PROPOSAL_ROUTES) as ProposalRoute[]) {
    const entry = PROPOSAL_ROUTES[key];
    const pattern = entry.path.replace(/\[\w+\]/g, "([\\w-]+)");
    const match = new RegExp(`^/api/dashboard/${pattern}$`).exec(path);
    if (match && entry.method === method) return { key, ids: match.slice(1) };
  }
  throw new Error(`${method} ${path} is not on the list`);
}

export interface Clicked {
  status: number;
  answer: any;
}

/** Null for `person`: nobody is logged in any more. */
export async function click(
  person: Person | null,
  card: ProposalDraft,
  values?: Record<string, string>
): Promise<Clicked> {
  const edited = applyEdits(card, values);
  if ("error" in edited) throw new Error(edited.error);
  const { action } = edited;
  if (!isAllowedAction(action)) throw new Error("not allowed");
  const { key, ids } = routeOf(action.method, action.path);
  const names = ROUTES[key].ids;
  const params = Object.fromEntries(names.map((name, at) => [name, ids[at]]));
  const handlers = (await ROUTES[key].load()) as Module;
  const req = requestOf(person, action.path, {
    method: action.method,
    body: action.body,
    headers: { [PROPOSAL_HEADER]: "v1" },
  });
  login.current = req.headers;
  const response = await handlers[action.method](req, {
    params: { ...params, locale: "at-AT" },
  });
  return { status: response.status, answer: await response.json() };
}
