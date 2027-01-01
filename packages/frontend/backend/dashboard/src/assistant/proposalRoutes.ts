/**
 * Everything the assistant can propose, and nothing else: which route of the
 * dashboard a card calls, with which method and which fields of the body.
 * Pure, for the server and the browser.
 *
 * Claude never names a path. A tool of ours picks an entry of this list with
 * `proposalAction`, and only the click of a person calls the route, with
 * their login; the route checks their rights as always.
 *
 * What releases, sends, deletes or changes rights and settings has a `weight`
 * and stands on a card of its own that says what it means. Never on this list:
 * means of payment, bank data, access for help, switching a protection off,
 * closing a company, accepting an offer for somebody. A test guards both.
 */
import type { ProposalRouteEntry } from "./proposalWeight";

const PLANNING = [
  "submitId",
  "startDate",
  "teamIds",
  "preferredTeamId",
  "reservedUntil",
  "workFactors",
  "fixedDays",
  "serviceKeys",
  "equipmentIds",
  "informCustomer",
] as const;

const CONTACT = [
  "kind",
  "firstName",
  "lastName",
  "companyName",
  "emails",
  "phones",
  "addresses",
  "people",
  "note",
  "tags",
] as const;

const removal = <P extends string>(path: P) =>
  ({ method: "DELETE", path, fields: [], weight: "two" }) as const;

/**
 * The parts of the Baukasten a company arranges itself, one by one: those of
 * the operator („standards“, „starter“) are not among them.
 */
const setupRoute = <P extends string, W extends "one" | "two">(
  part: P,
  weight: W
) =>
  ({
    method: "PUT",
    path: `settings/setup/${part}`,
    fields: ["value", "version"],
    weight,
  }) as const;
const SETUP_ROUTES = {
  setup_menu: setupRoute("menu", "one"),
  setup_services: setupRoute("services", "one"),
  setup_customFields: setupRoute("customFields", "one"),
  setup_roles: setupRoute("roles", "two"),
  setup_texts: setupRoute("texts", "one"),
  setup_automations: setupRoute("automations", "one"),
  setup_processes: setupRoute("processes", "one"),
  setup_assistant: setupRoute("assistant", "one"),
  setup_forms: setupRoute("forms", "one"),
  setup_notices: setupRoute("notices", "one"),
  setup_tour: setupRoute("tour", "one"),
} as const;

/** How long conversations are kept; shorter ones go for good. */
const KEEPING = {
  company: {
    method: "PUT",
    path: "settings/assistant-keeping",
    fields: ["projects", "others"],
  },
  submit: {
    method: "PUT",
    path: "submits/[submitId]/assistant-keeping",
    fields: ["own"],
  },
} as const;

export const PROPOSAL_ROUTES = {
  /** An earlier conversation of the person. */
  chatName: {
    method: "PATCH",
    path: "assistant/chats/[chatId]",
    fields: ["title"],
  },
  remove_pastChat: removal("assistant/chats/[chatId]"),
  /** The server refuses it if anything is kept shorter. */
  keepingLonger: { ...KEEPING.company, weight: "one" },
  /** `confirmed`: how many go at once; the server counts again. */
  keepingShorter: {
    ...KEEPING.company,
    fields: [...KEEPING.company.fields, "confirmed"],
    weight: "two",
  },
  submitKeepingLonger: { ...KEEPING.submit, weight: "one" },
  submitKeepingShorter: {
    ...KEEPING.submit,
    fields: [...KEEPING.submit.fields, "confirmed"],
    weight: "two",
  },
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
  /** What the project is about; it gets the steps it does not have yet. */
  submitServices: {
    method: "PUT",
    path: "submits/[submitId]/services",
    fields: ["keys", "stepKeys"],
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
      "serviceKeys",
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

  /* Money. ---------------------------------------------------------- */
  invoiceDraft: {
    method: "POST",
    path: "submits/[submitId]/invoices",
    fields: ["from", "percent", "invoiceId"],
  },
  /** It gets its number and stays as it is. Nothing is sent. */
  invoiceRelease: {
    method: "POST",
    path: "submits/[submitId]/invoices/[invoiceId]/action",
    fields: ["action", "revision"],
    fixed: { action: ["release"] },
    weight: "one",
  },
  /** With a Stornorechnung; like deleting, there is no way back. */
  invoiceCancel: {
    method: "POST",
    path: "submits/[submitId]/invoices/[invoiceId]/action",
    fields: ["action", "reason"],
    fixed: { action: ["cancel"] },
    weight: "two",
  },
  invoiceSend: {
    method: "POST",
    path: "submits/[submitId]/invoices/[invoiceId]/send",
    fields: ["to", "isByHand", "seen"],
    weight: "one",
  },
  invoiceReminder: {
    method: "POST",
    path: "submits/[submitId]/invoices/[invoiceId]/reminder",
    fields: ["kind", "to", "isByHand", "termDay"],
    weight: "one",
  },
  payment: {
    method: "POST",
    path: "submits/[submitId]/invoices/[invoiceId]/payments",
    fields: ["cents", "day", "note"],
  },
  /** The invoice of a Subfirma: nothing is paid by it, it only says so. */
  incomingInvoice: {
    method: "PATCH",
    path: "incoming-invoices/[incomingId]",
    fields: ["action", "text", "paidOn"],
    fixed: { action: ["ask", "approve", "pay"] },
    weight: "one",
  },

  /* What is still needed („Fehlendes anfordern“). --------------------- */
  /** `add`: one more file, besides what is there already. */
  requestAnswer: {
    method: "POST",
    path: "submits/[submitId]/requests/[requestId]/answer",
    fields: ["text", "add"],
  },
  requestInside: {
    method: "PATCH",
    path: "submits/[submitId]/requests/[requestId]",
    fields: ["action", "dueDate", "revision"],
    fixed: { action: ["accept", "deadline"] },
  },
  /** A mail goes out, or somebody does not see it any more. */
  requestOut: {
    method: "PATCH",
    path: "submits/[submitId]/requests/[requestId]",
    fields: ["action", "reason", "dueDate", "revision"],
    fixed: { action: ["again", "remind", "withdraw"] },
    weight: "one",
  },
  requestsAsk: {
    method: "POST",
    path: "submits/[submitId]/requests",
    fields: ["requests"],
    weight: "one",
  },
  requestsRemind: {
    method: "POST",
    path: "requests/remind",
    fields: ["submitIds"],
    weight: "one",
  },

  /* „Abläufe“. What they may do stands in them, not here. ------------- */
  processStart: {
    method: "POST",
    path: "submits/[submitId]/processes",
    fields: ["processId"],
    weight: "one",
  },
  /** The next block may write to the customer. */
  processGoOn: {
    method: "POST",
    path: "submits/[submitId]/processes/[runId]",
    fields: ["do"],
    fixed: { do: ["go", "skip", "pause", "resume", "yes", "no"] },
    weight: "one",
  },
  processEnd: {
    method: "POST",
    path: "submits/[submitId]/processes/[runId]",
    fields: ["do"],
    fixed: { do: ["stop"] },
    weight: "two",
  },
  /** What the assistant inside of an „Ablauf“ proposes. */
  processCard: {
    method: "POST",
    path: "submits/[submitId]/processes/[runId]/cards/[cardId]",
    fields: ["do"],
    fixed: { do: ["yes", "no"] },
    weight: "one",
  },
  processUndo: {
    method: "POST",
    path: "submits/[submitId]/processes/[runId]/undo",
    fields: ["blockId", "key"],
    weight: "two",
  },
  processStop: {
    method: "POST",
    path: "settings/processes/[processId]/stop",
    fields: [],
    weight: "two",
  },

  /* Release: what somebody outside gets to see. ----------------------- */
  offerRelease: {
    method: "POST",
    path: "submits/[submitId]/offers/[offerId]/action",
    fields: ["action", "revision", "send"],
    fixed: { action: ["release"] },
    weight: "one",
  },
  offerOut: {
    method: "POST",
    path: "submits/[submitId]/offers/[offerId]/action",
    fields: ["action"],
    fixed: { action: ["send", "markSent", "withdraw"] },
    weight: "one",
  },
  offerInside: {
    method: "POST",
    path: "submits/[submitId]/offers/[offerId]/action",
    fields: ["action"],
    fixed: { action: ["hold", "resume", "newVersion"] },
  },
  paperRelease: {
    method: "PATCH",
    path: "submits/[submitId]/papers/[paperId]",
    fields: ["action", "revision"],
    fixed: { action: ["release", "withdraw"] },
    weight: "one",
  },
  handoverRelease: {
    method: "PATCH",
    path: "submits/[submitId]/handover",
    fields: ["action", "revision"],
    fixed: { action: ["release", "withdraw"] },
    weight: "one",
  },
  projectClosing: {
    method: "POST",
    path: "submits/[submitId]/closing",
    fields: ["action", "revision", "reason"],
    fixed: { action: ["close", "reopen"] },
    weight: "one",
  },
  stepShown: {
    method: "PUT",
    path: "submits/[submitId]/steps/[stepId]",
    fields: ["visibility"],
    fixed: { visibility: ["public", "private"] },
    weight: "one",
  },
  chatShown: {
    method: "PUT",
    path: "submits/[submitId]/chats/[chatId]",
    fields: ["visibility"],
    fixed: { visibility: ["public", "private"] },
    weight: "one",
  },
  folderShown: {
    method: "PUT",
    path: "submits/[submitId]/vaults/[vaultId]",
    fields: ["visibility"],
    fixed: { visibility: ["public", "private"] },
    weight: "one",
  },

  /* Every day. ------------------------------------------------------- */
  freeTask: {
    method: "POST",
    path: "tasks",
    fields: ["title", "note", "submitId", "assigneeId", "dueDate", "repeat"],
  },
  freeTaskChange: {
    method: "PATCH",
    path: "tasks/[taskId]",
    fields: [
      "title",
      "note",
      "submitId",
      "assigneeId",
      "dueDate",
      "repeat",
      "revision",
      "state",
    ],
  },
  noticesRead: { method: "POST", path: "notices/read", fields: ["id", "all"] },
  /** Only for the person themselves. */
  projectMuted: {
    method: "POST",
    path: "notices/mute",
    fields: ["submitId", "muted"],
  },
  contactNew: { method: "POST", path: "contacts", fields: CONTACT },
  contactChange: {
    method: "PUT",
    path: "contacts/[contactId]",
    fields: CONTACT,
  },
  contactsTogether: {
    method: "POST",
    path: "contacts/[contactId]/merge",
    fields: ["others", "undo"],
    weight: "one",
  },
  contactFields: {
    method: "PUT",
    path: "contacts/[contactId]/fields",
    fields: ["values"],
  },
  projectFields: {
    method: "PUT",
    path: "submits/[submitId]/custom-fields",
    fields: ["of", "step", "task", "values"],
  },

  /* Other companies, own people on their jobs. ------------------------- */
  /** They get a mail, and the project once they accept. */
  guestOffer: {
    method: "POST",
    path: "submits/[submitId]/guests",
    fields: [
      "guestCompanyId",
      "emailAddress",
      "scope",
      "from",
      "to",
      "level",
      "stepIds",
      "vaultIds",
      "requirements",
      "amountCents",
    ],
    weight: "one",
  },
  guestAnswer: {
    method: "PATCH",
    path: "submits/[submitId]/guests/[guestId]",
    fields: ["action", "text"],
    fixed: { action: ["answer"] },
    weight: "one",
  },
  /** Takes the project away from all of their people. */
  guestEnd: {
    method: "PATCH",
    path: "submits/[submitId]/guests/[guestId]",
    fields: ["action"],
    fixed: { action: ["end"] },
    weight: "two",
  },
  jobAnswer: {
    method: "PATCH",
    path: "jobs/[jobId]",
    fields: ["action", "text"],
    fixed: { action: ["accept", "decline", "ask"] },
    weight: "one",
  },
  jobEnd: {
    method: "PATCH",
    path: "jobs/[jobId]",
    fields: ["action"],
    fixed: { action: ["end"] },
    weight: "two",
  },
  /** Who of the own people gets into the project of the other company. */
  jobPeople: {
    method: "PUT",
    path: "jobs/[jobId]/people",
    fields: ["userIds"],
    weight: "two",
  },
  jobInvoiceDraft: {
    method: "POST",
    path: "jobs/[jobId]/invoices",
    fields: ["kind"],
  },
  jobInvoiceSend: {
    method: "POST",
    path: "jobs/[jobId]/invoices/[invoiceId]/action",
    fields: ["action", "revision", "text"],
    fixed: { action: ["send", "answer"] },
    weight: "one",
  },
  availability: {
    method: "PUT",
    path: "crew/availability",
    fields: ["week", "exceptions", "isShared"],
  },
  qualificationNew: {
    method: "POST",
    path: "crew/qualifications",
    fields: ["kind", "name", "validUntil"],
  },
  qualificationChange: {
    method: "PUT",
    path: "crew/qualifications/[qualificationId]",
    fields: ["kind", "name", "validUntil"],
  },

  /* Questionnaires and PV-Konfiguratoren. ------------------------------ */
  /** A draft; nobody outside sees it. */
  formNew: {
    method: "POST",
    path: "questionnaires",
    fields: ["name", "starter", "copyOf", "draft"],
  },
  /** One for several „Leistungen“; a draft as well. */
  formForServices: {
    method: "POST",
    path: "services/questionnaire",
    fields: ["name", "keys"],
  },
  formChange: {
    method: "PUT",
    path: "questionnaires/[formId]",
    fields: ["version", "draft", "name"],
  },
  formPublish: {
    method: "POST",
    path: "questionnaires/[formId]/publish",
    fields: ["version"],
    weight: "one",
  },
  formRetire: {
    method: "POST",
    path: "questionnaires/[formId]/retire",
    fields: ["isRetired"],
    weight: "one",
  },
  pvNew: {
    method: "POST",
    path: "pv-configurators",
    fields: ["name", "copyOf"],
  },
  /** Counts at once wherever it is shown. */
  pvChange: {
    method: "PUT",
    path: "pv-configurators/[configuratorId]",
    fields: ["version", "name", "options"],
    weight: "one",
  },

  /* Settings. ---------------------------------------------------------- */
  ...SETUP_ROUTES,
  /** Switches with their values, never a protection: see keptSwitches.ts. */
  feature: {
    method: "PUT",
    path: "settings/features",
    fields: ["group", "features"],
    weight: "one",
  },
  /** Only what is named; the route refuses bank data here. */
  company: {
    method: "PATCH",
    path: "settings/company",
    fields: [
      "name",
      "street",
      "postalCode",
      "city",
      "phone",
      "email",
      "web",
      "registerNumber",
      "registerCourt",
    ],
    weight: "one",
  },
  montageSettings: {
    method: "PUT",
    path: "settings/montage",
    fields: [
      "workingWeekdays",
      "durationRules",
      "surcharges",
      "twoTeamHalving",
      "hoursPerDay",
      "bufferDays",
      "leadBaseWeeks",
      "leadHeavyWeeks",
      "holdTtlMinutes",
      "horizonDays",
      "additionalNonWorkingDays",
    ],
    weight: "one",
  },
  /** Can bring back rights that were taken away. */
  settingsBack: {
    method: "POST",
    path: "settings/history",
    fields: ["id"],
    weight: "two",
  },
  templateCopy: {
    method: "POST",
    path: "step-templates",
    fields: ["copyOf"],
  },
  templateStandard: {
    method: "PATCH",
    path: "step-templates/[templateKey]",
    fields: ["isStandard"],
    fixed: { isStandard: [true] },
    weight: "one",
  },
  templateChange: {
    method: "PUT",
    path: "step-templates/[templateKey]",
    fields: ["name", "description", "steps", "version"],
    weight: "one",
  },

  /* People and what they may do. --------------------------------------- */
  personInvite: {
    method: "POST",
    path: "settings/people",
    fields: [
      "emailAddress",
      "firstName",
      "lastName",
      "template",
      "montageTeamId",
    ],
    weight: "two",
  },
  /** The same mail once more. */
  personInviteAgain: {
    method: "POST",
    path: "settings/people/[personId]/invite",
    fields: [],
    weight: "one",
  },
  personRights: {
    method: "PATCH",
    path: "admin/users/[personId]",
    fields: ["accessRights", "roleId", "montageTeamId"],
    weight: "two",
  },
  personRemove: {
    method: "DELETE",
    path: "settings/people/[personId]",
    fields: [],
    weight: "two",
  },
  memberInvite: {
    method: "POST",
    path: "submits/[submitId]/invitations",
    fields: ["emailAddress", "name", "rights"],
    weight: "two",
  },
  memberInviteAgain: {
    method: "POST",
    path: "submits/[submitId]/invitations/[personId]",
    fields: [],
    weight: "one",
  },
  /** The whole list; the route compares it with the one of before. */
  members: {
    method: "PUT",
    path: "submits/[submitId]",
    fields: ["members", "previousMembers"],
    weight: "two",
  },
  accessGrant: {
    method: "POST",
    path: "access-requests/[requestId]",
    fields: ["decision"],
    fixed: { decision: ["approve"] },
    weight: "two",
  },
  accessRefuse: {
    method: "POST",
    path: "access-requests/[requestId]",
    fields: ["decision"],
    fixed: { decision: ["reject"] },
    weight: "one",
  },
  teamNew: {
    method: "POST",
    path: "montage/teams",
    fields: ["name", "color"],
    weight: "one",
  },
  teamChange: {
    method: "PATCH",
    path: "montage/teams/[teamId]",
    fields: ["name", "active"],
    weight: "one",
  },

  /* Evaluation, signatures, subscription, help. ------------------------ */
  checkNote: {
    method: "POST",
    path: "weekly-check",
    fields: ["key", "kind", "until"],
  },
  acceptanceNew: {
    method: "POST",
    path: "submits/[submitId]/signatures/acceptances",
    fields: ["day", "place", "people", "scope", "result", "remarks", "defects"],
  },
  /** PDF and mails of something that is signed. */
  signedSend: {
    method: "POST",
    path: "submits/[submitId]/signatures/[signedId]/send",
    fields: [],
    weight: "one",
  },
  /** With the means of payment there are; ordering is for the page. */
  planChange: {
    method: "POST",
    path: "subscription/change",
    fields: ["planId", "interval", "persons", "at"],
    weight: "one",
  },
  helpAsk: {
    method: "POST",
    path: "help",
    fields: ["text", "page"],
    weight: "one",
  },
  helpAnswer: {
    method: "PUT",
    path: "help/[requestId]",
    fields: ["text"],
    weight: "one",
  },
  /** Only at the operator: to somebody of another company. */
  operatorHelp: {
    method: "PUT",
    path: "operator/help/[requestId]",
    fields: ["text"],
    weight: "one",
  },

  /* Lists that are taken over. ------------------------------------------ */
  importTable: {
    method: "PATCH",
    path: "imports/[importId]/tables/[tableId]",
    fields: ["isOn", "targets", "mapping", "options", "words"],
  },
  importApply: {
    method: "POST",
    path: "imports/[importId]",
    fields: ["do"],
    fixed: { do: ["apply", "resume"] },
    weight: "one",
  },
  /** PDF and photos go to Claude, which costs something. */
  importRead: {
    method: "POST",
    path: "imports/[importId]",
    fields: ["do", "readings"],
    fixed: { do: ["read"] },
    weight: "one",
  },
  importUndo: {
    method: "POST",
    path: "imports/[importId]/undo",
    fields: ["withChanged"],
    weight: "two",
  },

  /* Deleting. ---------------------------------------------------------- */
  remove_import: removal("imports/[importId]"),
  remove_submit: removal("submits/[submitId]"),
  remove_step: removal("submits/[submitId]/steps/[stepId]"),
  remove_task: removal("submits/[submitId]/steps/[stepId]/tasks/[taskId]"),
  remove_freeTask: removal("tasks/[taskId]"),
  remove_message: removal("submits/[submitId]/messages/[messageId]"),
  remove_asset: removal("submits/[submitId]/vaults/[vaultId]/assets/[assetId]"),
  remove_offer: removal("submits/[submitId]/offers/[offerId]"),
  remove_invoice: removal("submits/[submitId]/invoices/[invoiceId]"),
  remove_payment: removal(
    "submits/[submitId]/invoices/[invoiceId]/payments/[paymentId]"
  ),
  remove_paper: removal("submits/[submitId]/papers/[paperId]"),
  remove_material: removal("submits/[submitId]/material/[lineId]"),
  remove_workTime: removal("submits/[submitId]/work-times/[timeId]"),
  remove_extraService: removal("submits/[submitId]/extra-services/[serviceId]"),
  remove_acceptance: removal(
    "submits/[submitId]/signatures/acceptances/[acceptanceId]"
  ),
  remove_invitation: removal("submits/[submitId]/invitations/[personId]"),
  remove_jobInvoice: removal("jobs/[jobId]/invoices/[invoiceId]"),
  remove_qualification: removal("crew/qualifications/[qualificationId]"),
  remove_form: removal("questionnaires/[formId]"),
  remove_pv: removal("pv-configurators/[configuratorId]"),
  remove_template: removal("step-templates/[templateKey]"),
  remove_funding: removal("funding/[fundingId]"),
} as const satisfies Record<string, ProposalRouteEntry>;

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
  method: ProposalRouteEntry["method"];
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

/** The entry of the list a call belongs to, or null. */
function entryOf(action: ProposalAction): ProposalRouteEntry | null {
  const entries: ProposalRouteEntry[] = Object.values(PROPOSAL_ROUTES);
  return (
    entries.find(({ method, path, fields, fixed }) => {
      const pattern = path.replace(/\[\w+\]/g, ID).replace(/\//g, "\\/");
      return (
        method === action.method &&
        new RegExp(`^${PREFIX.replace(/\//g, "\\/")}${pattern}$`).test(
          action.path
        ) &&
        Object.keys(action.body).every((field) => fields.includes(field)) &&
        Object.entries(fixed ?? {}).every(([field, values]) =>
          values.includes(action.body[field])
        )
      );
    }) ?? null
  );
}

/** Is this a call from the list, with no other field in the body? */
export const isAllowedAction = (action: ProposalAction): boolean =>
  !!entryOf(action);

/** Null: an entry like any other. */
export const weightOf = (
  action: ProposalAction
): NonNullable<ProposalRouteEntry["weight"]> | null =>
  entryOf(action)?.weight ?? null;
