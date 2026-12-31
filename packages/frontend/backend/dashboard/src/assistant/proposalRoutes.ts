/**
 * Everything the assistant can propose, and nothing else: which route of the
 * dashboard a card calls, with which method and which fields of the body.
 * Pure, for the server and the browser.
 *
 * Claude never names a path. A tool of ours picks an entry of this list with
 * `proposalAction`, and only the click of a person calls the route, with
 * their login; the route checks their rights as always.
 *
 * Never on this list: releasing, sending or accepting offers, invoices and
 * papers, deleting, inviting, members, visibility, settings. A test guards it.
 */

const PLANNING = [
  "submitId",
  "startDate",
  "teamIds",
  "preferredTeamId",
  "reservedUntil",
  "workFactors",
  "fixedDays",
  "equipmentIds",
  "informCustomer",
] as const;

export const PROPOSAL_ROUTES = {
  /** Plan or, with `reservedUntil`, reserve the Montage. */
  bookingPlan: {
    method: "POST",
    path: "montage/bookings/schedule",
    fields: PLANNING,
  },
  bookingMove: {
    method: "POST",
    path: "montage/bookings/reschedule",
    fields: PLANNING,
  },
  /** Another team or other equipment on the same days. */
  bookingChange: {
    method: "PATCH",
    path: "montage/bookings/[bookingId]",
    fields: ["fromTeamId", "toTeamId", "equipmentIds"],
  },
  bookingConfirm: {
    method: "POST",
    path: "montage/bookings/[bookingId]/confirm",
    fields: [],
  },
  bookingCancel: {
    method: "POST",
    path: "montage/bookings/[bookingId]/cancel",
    fields: ["informCustomer"],
  },
  /** The team says whether it comes. */
  bookingAnswer: {
    method: "POST",
    path: "montage/bookings/[bookingId]/response",
    fields: ["accepted", "reason", "teamId"],
  },
  /** The customer picks or moves the day. */
  customerBooking: {
    method: "POST",
    path: "submits/[submitId]/booking",
    fields: ["startDate", "teamId"],
  },
  /** The next step becomes the current one. */
  currentStep: {
    method: "PUT",
    path: "submits/[submitId]",
    fields: ["currentStepId"],
  },
  stepPlan: {
    method: "PUT",
    path: "submits/[submitId]/steps/[stepId]/plan",
    fields: ["dueDate", "assigneeId"],
  },
  stepFiles: {
    method: "PUT",
    path: "submits/[submitId]/steps/[stepId]",
    fields: ["addAssets"],
  },
  taskAdd: {
    method: "POST",
    path: "submits/[submitId]/steps/[stepId]/tasks",
    fields: ["title", "needsPhoto"],
  },
  taskChange: {
    method: "PATCH",
    path: "submits/[submitId]/steps/[stepId]/tasks/[taskId]",
    fields: ["done", "title", "needsPhoto", "photo"],
  },
  stepMessage: {
    method: "POST",
    path: "submits/[submitId]/steps/[stepId]/messages",
    fields: ["message", "assets", "clientId"],
  },
  chatMessage: {
    method: "POST",
    path: "submits/[submitId]/chats/[chatId]/messages",
    fields: ["message", "assets", "clientId"],
  },
  workTime: {
    method: "POST",
    path: "submits/[submitId]/work-times",
    fields: [
      "day",
      "persons",
      "names",
      "from",
      "to",
      "breakMinutes",
      "km",
      "note",
    ],
  },
  extraService: {
    method: "POST",
    path: "submits/[submitId]/extra-services",
    fields: [
      "day",
      "what",
      "persons",
      "hours",
      "material",
      "km",
      "performedBy",
    ],
  },
  materialLines: {
    method: "POST",
    path: "submits/[submitId]/material",
    fields: ["lines", "origin", "fromOffer"],
  },
  /** Without the e-mail address: it decides which customer sees the Anfrage. */
  submitDetails: {
    method: "PUT",
    path: "submits/[submitId]/manual",
    fields: [
      "firstName",
      "lastName",
      "phone",
      "address",
      "services",
      "note",
      "source",
    ],
  },
  /** Without „Kunden einladen“. */
  newSubmit: {
    method: "POST",
    path: "submits/manual",
    fields: [
      "title",
      "firstName",
      "lastName",
      "email",
      "phone",
      "address",
      "services",
      "note",
      "source",
      "data",
    ],
  },
  /** Claude writes a draft; the office checks and releases it on its page. */
  offerDraft: {
    method: "POST",
    path: "submits/[submitId]/offers/draft",
    fields: ["messageIds"],
  },
  paperStart: {
    method: "POST",
    path: "submits/[submitId]/papers",
    fields: ["kind"],
  },
  paperDraft: {
    method: "POST",
    path: "submits/[submitId]/papers/[paperId]/draft",
    fields: [],
  },
  folderFile: {
    method: "POST",
    path: "submits/[submitId]/vaults/[vaultId]/assets",
    fields: ["asset", "description"],
  },
  /** What lies in the Abschlussmappe; the customer sees it after a release. */
  handoverFiles: {
    method: "PUT",
    path: "submits/[submitId]/handover",
    fields: ["revision", "items"],
  },
} as const satisfies Record<
  string,
  {
    method: "POST" | "PUT" | "PATCH";
    /** Below /api/dashboard/, like the folders of the routes. */
    path: string;
    fields: readonly string[];
  }
>;

export type ProposalRoute = keyof typeof PROPOSAL_ROUTES;

type NamesIn<Path extends string> =
  Path extends `${string}[${infer Name}]${infer Rest}`
    ? Name | NamesIn<Rest>
    : never;
type PathOf<R extends ProposalRoute> = (typeof PROPOSAL_ROUTES)[R]["path"];
type BodyOf<R extends ProposalRoute> = {
  [K in (typeof PROPOSAL_ROUTES)[R]["fields"][number]]?: unknown;
};

/** What a click calls. */
export interface ProposalAction {
  method: "POST" | "PUT" | "PATCH";
  /** "/api/dashboard/submits/…" */
  path: string;
  body: Record<string, unknown>;
}

const PREFIX = "/api/dashboard/";
/** Ids of ours; nothing that could lead out of the path. */
const ID = "[A-Za-z0-9_-]{1,64}";
const isId = new RegExp(`^${ID}$`);

/**
 * The call for a card: entry, ids for the places in the path, body. Throws if
 * an id or a field does not belong there — that is a mistake in our tool.
 */
export function proposalAction<R extends ProposalRoute>(
  route: R,
  ids: { [Name in NamesIn<PathOf<R>>]: string },
  body: BodyOf<R> = {}
): ProposalAction {
  const { method, path } = PROPOSAL_ROUTES[route];
  const action: ProposalAction = {
    method,
    path:
      PREFIX +
      path.replace(/\[(\w+)\]/g, (_, name: string) => {
        const id = (ids as Record<string, unknown>)[name];
        if (typeof id !== "string" || !isId.test(id)) {
          throw new Error(`${route}: ${name} is no id`);
        }
        return id;
      }),
    body: body as Record<string, unknown>,
  };
  if (!isAllowedAction(action)) {
    throw new Error(`${route}: the body has a field that is not allowed`);
  }
  return action;
}

/** Is this a call from the list, with no other field in the body? */
export function isAllowedAction(action: ProposalAction): boolean {
  return Object.values(PROPOSAL_ROUTES).some(({ method, path, fields }) => {
    const pattern = path.replace(/\[\w+\]/g, ID).replace(/\//g, "\\/");
    return (
      method === action.method &&
      new RegExp(`^${PREFIX.replace(/\//g, "\\/")}${pattern}$`).test(
        action.path
      ) &&
      Object.keys(action.body).every((field) =>
        (fields as readonly string[]).includes(field)
      )
    );
  });
}
