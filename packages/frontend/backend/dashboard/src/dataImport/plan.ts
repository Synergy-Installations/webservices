/**
 * What each row of the lists would become: compared with what the company
 * already has and with the rows before. Pure: the preview shows it, and
 * „Übernehmen“ stores exactly this and works it off (applyImport.ts).
 *
 * Nothing is guessed. What does not fit says so at its column, and a row
 * that misses something important is left out as a whole.
 */
import {
  addsNothing,
  type ContactData,
  contactKeys,
  contactName,
  type ContactPerson,
  hasIdentity,
  missingIn,
  personName,
  phoneKey,
  withAdded,
} from "../daily/contacts";
import { contactFromCells } from "../daily/contactImport";
import { FREE_TASK_LIMITS } from "../daily/tasks";
import { INVOICE_LIMITS } from "../closing/invoice";
import type { Unit } from "../material/groups";
import { compareRows, type KnownArticle } from "../material/priceImport";
import { addDays } from "../orders/stepDue";
import { formatDay } from "../platform/inputs";
import { foldText } from "../platform/searchText";
import { MANUAL_SUBMIT_LIMITS } from "../submits/manualSubmit";
import {
  type ImportPreview,
  type ImportQuestion,
  type ImportTable,
  NEW_PROJECT,
  NO_ROWS,
  type PreviewRow,
  QUESTIONS_AT_ONCE,
  type RowChoice,
  type RowProblem,
  type RowState,
  type RowTwin,
  type TargetCounts,
  type TwinReason,
} from "./run";
import {
  type FieldKey,
  FIELD_KEYS,
  IMPORT_FIELDS,
  IMPORT_TARGETS,
  type ImportTarget,
  MUST_HAVE,
} from "./targets";
import { readDay, readMoney, readYes, wordKey } from "./values";

/** A row as it is stored (db/models/importPiece.ts). */
export interface PieceRow {
  n: number;
  cells: string[];
  place?: string;
  isFixed?: boolean;
  choice?: RowChoice;
  /** Chosen for this row: a project of the customer, or NEW_PROJECT. */
  project?: string;
}

export interface NewProject {
  title: string;
  emailAddress: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  note: string;
  serviceKey: string | null;
  /** Title of the step it is at. */
  step: string;
  day: string | null;
  contactId: string | null;
}
export interface NewArticle {
  partnerId: string | null;
  number: string;
  name: string;
  unit: Unit;
  cents: number;
}
export interface NewBooking {
  projectId: string;
  teamId: string;
  days: string[];
}
export interface NewTask {
  title: string;
  note: string;
  projectId: string | null;
  personId: string | null;
  due: string | null;
  isDone: boolean;
}
export interface NewInvoice {
  projectId: string;
  number: string;
  day: string;
  due: string | null;
  cents: number;
  paidCents: number;
  recipient: string;
}

/** One thing that is done for a row, in this order. */
export type Part =
  | { target: "contact"; does: "create"; id: string; data: ContactData }
  | { target: "contact"; does: "change"; id: string; data: ContactData }
  | { target: "contact"; does: "use"; id: string }
  | { target: "project"; does: "create"; id: string; data: NewProject }
  | { target: "project"; does: "use"; id: string }
  | { target: "article"; does: "create"; id: string; data: NewArticle }
  | { target: "article"; does: "change"; id: string; data: NewArticle }
  | { target: "booking"; does: "create"; id: string; data: NewBooking }
  | { target: "task"; does: "create"; id: string; data: NewTask }
  | { target: "invoice"; does: "create"; id: string; data: NewInvoice };

export interface PlannedRow {
  n: number;
  /** Who or what it is about, for the lists. */
  name: string;
  state: RowState;
  problems: RowProblem[];
  parts: Part[];
  twin: RowTwin | null;
  /** The list names no project, and the customer has these. */
  projects?: Named[];
}

interface Named {
  key: string;
  name: string;
}

/** What the company has, and what it allows. */
export interface Known {
  contacts: { _id: string; contact: ContactData }[];
  projects: {
    _id: string;
    title: string;
    /** What it is called to choose from, if it has no title. */
    label?: string;
    contactId: string | null;
    /** Keys of its services, and the day of the Anfrage if a list said it. */
    services?: string[];
    day?: string | null;
  }[];
  articles: (KnownArticle & { partnerId: string | null })[];
  dealers: Named[];
  services: Named[];
  /** Titles of the steps of the Vorlagen. */
  steps: string[];
  teams: Named[];
  /** „Name“ and, as a second way, the e-mail address. */
  people: (Named & { email: string })[];
  invoiceNumbers: string[];
  /** Projects that have an appointment. */
  bookedProjects: string[];
  /** „<team>:<day>“ */
  busyDays: string[];
  isWorkday: (day: string) => boolean;
  /** „Kontakte“ is on: without, a project only keeps the words. */
  hasContacts: boolean;
}

export interface PlanInput {
  tables: { table: ImportTable; rows: readonly PieceRow[] }[];
  known: Known;
  /** The same id each time for the same row: nothing is made twice. */
  makeId: (table: string, row: number, target: ImportTarget) => string;
}

export interface Planned {
  table: ImportTable;
  rows: PlannedRow[];
}

/** An appointment over more days than that is a slip. */
const MAX_BOOKING_DAYS = 60;
const ORDER: readonly ImportTarget[] = [
  "contact",
  "project",
  "article",
  "booking",
  "task",
  "invoice",
];

/** Lists of customers before those of their projects, and so on. */
const placeOf = ({ targets }: ImportTable): number =>
  Math.max(0, ...targets.map((target) => ORDER.indexOf(target)));

class Problems {
  readonly list: RowProblem[] = [];
  isError = false;
  constructor(private readonly table: ImportTable) {}
  private add(field: FieldKey | null, text: string) {
    const column = field ? this.table.mapping.indexOf(field) : -1;
    this.list.push({ column: column < 0 ? null : column, text });
  }
  /** The value stays away, the rest of the row is taken over. */
  note(field: FieldKey | null, text: string) {
    this.add(field, text);
  }
  /** The whole row stays away. */
  error(field: FieldKey | null, text: string) {
    this.add(field, text);
    this.isError = true;
  }
}

const unreadable = (text: string, what: string): string =>
  `„${text.slice(0, 40)}“ ist ${what}.`;

/** Contacts of the company and those planned before, by what they are known by. */
function contactIndex(known: Known["contacts"]) {
  type Entry = { _id: string; contact: ContactData };
  const byEmail = new Map<string, Entry>();
  const byName = new Map<string, Entry[]>();
  const add = (entry: Entry) => {
    for (const email of entry.contact.emails) byEmail.set(email, entry);
    for (const { email } of entry.contact.people) {
      if (email && !byEmail.has(email)) byEmail.set(email, entry);
    }
    const name = wordKey(contactName(entry.contact));
    const same = byName.get(name);
    if (same) same.push(entry);
    else byName.set(name, [entry]);
  };
  known.forEach(add);
  return {
    add,
    /** Its data changed: later rows compare with what it is by then. */
    update(entry: Entry, contact: ContactData) {
      entry.contact = contact;
      for (const email of contact.emails) {
        if (!byEmail.has(email)) byEmail.set(email, entry);
      }
    },
    find(contact: ContactData): { entry: Entry; by: TwinReason } | null {
      for (const email of contact.emails) {
        const entry = byEmail.get(email);
        if (entry) return { entry, by: "email" };
      }
      if (!personName(contact) && !contact.companyName) return null;
      const same = byName.get(wordKey(contactName(contact))) ?? [];
      const phones = new Set(contact.phones.map(phoneKey).filter(Boolean));
      const byPhone = same.find(({ contact: other }) =>
        other.phones.some((phone) => phones.has(phoneKey(phone)))
      );
      if (byPhone) return { entry: byPhone, by: "phone" };
      return same[0] ? { entry: same[0], by: "name" } : null;
    },
    /** How many are called the same. */
    namesakes: (contact: ContactData): number =>
      byName.get(wordKey(contactName(contact)))?.length ?? 0,
  };
}

/** The same name alone: the same person only if nothing speaks against it. */
function suggestionFor(
  contact: ContactData,
  other: ContactData,
  by: TwinReason,
  namesakes: number
): RowTwin["suggestion"] {
  if (by !== "name") return "add";
  const differs = (own: readonly string[], theirs: readonly string[]) =>
    own.length > 0 && theirs.length > 0;
  return namesakes > 1 ||
    differs(contact.emails, other.emails) ||
    differs(contact.phones, other.phones)
    ? "new"
    : "add";
}

const PROJECT_FIELDS = FIELD_KEYS.filter(
  (key) => IMPORT_FIELDS[key].target === "project"
);

/** A project, and what tells it apart from others of the same customer. */
interface KnownJob {
  _id: string;
  name: string;
  label?: string;
  contactId: string | null;
  services: readonly string[];
  /** The services are only the words of the list: nobody knows them here. */
  isUnread?: boolean;
  /** It was there before this import. */
  isStored?: boolean;
  day: string | null;
}

/** „Wallbox“ beside „Photovoltaik“, or another day: that is a second job. */
const isOtherJob = (
  row: Pick<KnownJob, "services" | "isUnread" | "day">,
  project: KnownJob
): boolean =>
  (row.services.length > 0 &&
    project.services.length > 0 &&
    // An unknown word says nothing about a project that was there before.
    !(row.isUnread && project.isStored) &&
    !row.services.some((service) => project.services.includes(service))) ||
  (!!row.day && !!project.day && row.day !== project.day);

const shownDay = (day: string) => day.split("-").reverse().join(".");

/** So many projects of one customer are offered to choose from. */
const MAX_OFFERED = 30;

export function planImport({ tables, known, makeId }: PlanInput): Planned[] {
  const contacts = contactIndex(known.contacts.map((entry) => ({ ...entry })));
  const serviceName = (key: string) =>
    known.services.find((service) => service.key === key)?.name ?? "";
  const byTitle = new Map<string, KnownJob[]>();
  const byContact = new Map<string, KnownJob[]>();
  const put = (
    map: Map<string, KnownJob[]>,
    key: string | null,
    project: KnownJob
  ) => {
    if (!key) return;
    const list = map.get(key);
    if (list) list.push(project);
    else map.set(key, [project]);
  };
  const addProject = (project: KnownJob) => {
    put(byTitle, wordKey(project.name), project);
    put(byContact, project.contactId, project);
  };
  known.projects.forEach(({ _id, title, label, contactId, services, day }) =>
    addProject({
      _id,
      name: title,
      label,
      contactId,
      services: services ?? [],
      isStored: true,
      day: day ?? null,
    })
  );
  const offer = (project: KnownJob): Named => ({
    key: project._id,
    name: [
      project.name || project.label,
      ...project.services.map(serviceName),
      project.day && shownDay(project.day),
    ]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 200),
  });
  const numbers = new Set(known.invoiceNumbers.map(wordKey));
  const booked = new Set(known.bookedProjects);
  const busy = new Set(known.busyDays);

  const planTable = (
    table: ImportTable,
    rows: readonly PieceRow[]
  ): PlannedRow[] => {
    const { options, targets } = table;
    const indexOf = new Map<FieldKey, number>();
    table.mapping.forEach((field, index) => {
      if (field) indexOf.set(field, index);
    });
    const articles = targets.includes("article")
      ? planArticles(table, rows, indexOf)
      : null;
    const does = (target: ImportTarget) => targets.includes(target);

    return rows.map((row): PlannedRow => {
      const problems = new Problems(table);
      const parts: Part[] = [];
      // What later rows may count on, only if this one is taken over.
      const later: (() => void)[] = [];
      let twin: RowTwin | null = null;
      let offered: readonly KnownJob[] = [];
      const cell = (field: FieldKey): string => {
        const index = indexOf.get(field);
        return index === undefined ? "" : (row.cells[index] ?? "").trim();
      };
      const day = (field: FieldKey, isNeeded = false): string | null => {
        const text = cell(field);
        const read = text ? readDay(text) : null;
        if (text && !read) {
          const problem = unreadable(text, "kein Datum");
          if (isNeeded) problems.error(field, problem);
          else problems.note(field, problem);
        }
        return read;
      };
      const money = (field: FieldKey): number | null => {
        const text = cell(field);
        const cents = text ? readMoney(text) : null;
        if (text && cents === null) {
          problems.error(field, unreadable(text, "kein Betrag"));
        }
        return cents;
      };
      const word = (field: FieldKey, options: readonly Named[]) => {
        const text = cell(field);
        if (!text) return null;
        const found = findWord(table, field, text, options);
        if (found === undefined) {
          problems.note(field, unreadable(text, "hier nicht bekannt"));
        }
        return found || null;
      };
      const done = (name: string): PlannedRow => {
        const base = {
          n: row.n,
          name,
          problems: problems.list,
          twin,
          ...(offered.length
            ? { projects: offered.slice(0, MAX_OFFERED).map(offer) }
            : {}),
        };
        if (problems.isError) return { ...base, state: "error", parts: [] };
        later.forEach((note) => note());
        return { ...base, state: stateOf(parts), parts };
      };

      if (row.choice === "off") {
        return {
          n: row.n,
          name: row.cells.find(Boolean) ?? "",
          state: "skipped",
          problems: [],
          parts: [],
          twin: null,
        };
      }

      if (articles) {
        const planned = articles.get(row.n);
        if (planned?.part) parts.push(planned.part);
        if (planned?.problem) {
          problems.error(planned.problem.field, planned.problem.text);
        }
        return done(planned?.name ?? "");
      }

      // --- Whose row it is ---------------------------------------------------
      const { contact, wrong } = contactFromCells(
        (field) => cell(`contact.${field}`),
        does("contact") ? options.tag : ""
      );
      if (wrong) {
        problems.note(
          `contact.${wrong.field}`,
          unreadable(
            wrong.text,
            wrong.field === "email"
              ? "keine E-Mail-Adresse"
              : "keine Telefonnummer"
          )
        );
      }
      const isSomebody = hasIdentity(contact);
      const name = isSomebody ? contactName(contact) : "";
      let contactId: string | null = null;
      if (isSomebody && known.hasContacts) {
        const match = contacts.find(contact);
        if (match) {
          const { entry, by } = match;
          const suggestion = suggestionFor(
            contact,
            entry.contact,
            by,
            contacts.namesakes(contact)
          );
          twin = { name: contactName(entry.contact), by, suggestion };
          const rule =
            row.choice ??
            (options.duplicates === "suggest"
              ? suggestion
              : options.duplicates);
          // An address belongs to one contact only.
          const isNew = rule === "new" && by !== "email";
          const added = missingIn(entry.contact, contact);
          // The address of somebody who works there stays theirs.
          added.emails = added.emails.filter(
            (email) =>
              !entry.contact.people.some(
                (person: ContactPerson) => person.email === email
              )
          );
          if (isNew) twin = { ...twin, suggestion };
          else {
            contactId = entry._id;
            if (!does("contact") || rule === "skip" || addsNothing(added)) {
              parts.push({ target: "contact", does: "use", id: entry._id });
            } else {
              parts.push({
                target: "contact",
                does: "change",
                id: entry._id,
                data: contact,
              });
              later.push(() =>
                contacts.update(entry, withAdded(entry.contact, added))
              );
              if (
                by === "email" &&
                personName(contact) &&
                personName(entry.contact) &&
                foldText(personName(contact)) !==
                  foldText(personName(entry.contact))
              ) {
                problems.note(
                  null,
                  `Heißt bei Ihnen „${contactName(entry.contact)}“. Der Name bleibt.`
                );
              }
            }
          }
        }
        if (!contactId && does("contact")) {
          const id = makeId(table.id, row.n, "contact");
          contactId = id;
          parts.push({
            target: "contact",
            does: "create",
            id,
            data: contact,
          });
          later.push(() => contacts.add({ _id: id, contact }));
        }
      }
      // Customers with and without a project in one list: nothing stands in
      // the columns of a project, so this one has none.
      const hasNoProject =
        targets.length === 2 &&
        does("contact") &&
        does("project") &&
        table.mapping.includes("project.title") &&
        PROJECT_FIELDS.every((key) => !cell(key));
      const isOnlyContact =
        hasNoProject || (targets.length === 1 && does("contact"));
      if (isOnlyContact && !isSomebody) {
        if (!problems.list.length) {
          problems.note(
            null,
            "Kein Name, keine E-Mail-Adresse, keine Telefonnummer."
          );
        }
        return { ...done(""), state: "skipped" };
      }

      // --- Its project -------------------------------------------------------
      const title = cell("project.title").replace(/\s+/g, " ");
      const needsProject =
        !hasNoProject &&
        targets.some((target) => target !== "contact" && target !== "task");
      let projectId: string | null = null;
      if (needsProject || (does("task") && (title || contactId))) {
        const sameTitle = title ? (byTitle.get(wordKey(title)) ?? []) : [];
        offered =
          !title && contactId ? (byContact.get(contactId) ?? []).slice() : [];
        const serviceWord = does("project") ? cell("project.service") : "";
        const serviceKey = serviceWord
          ? findWord(table, "project.service", serviceWord, known.services)
          : "";
        const job = {
          services:
            serviceWord && serviceKey !== ""
              ? [serviceKey ?? wordKey(serviceWord)]
              : [],
          isUnread: !!serviceWord && serviceKey === undefined,
          day: does("project") ? readDay(cell("project.day")) : null,
        };
        const chosen = offered.find(({ _id }) => _id === row.project);
        // „PV-Anlage“ can be the name of many projects.
        const own = title
          ? sameTitle.filter(
              (project) =>
                !contactId ||
                !project.contactId ||
                project.contactId === contactId
            )
          : row.project === NEW_PROJECT && does("project")
            ? []
            : chosen
              ? [chosen]
              : offered.filter((project) => !isOtherJob(job, project));
        if (own.length === 1 || (own.length > 1 && title && contactId)) {
          projectId = own[0]._id;
          parts.push({ target: "project", does: "use", id: projectId });
        } else if (own.length > 1) {
          const text = title
            ? `Mehrere Projekte heißen „${title.slice(0, 60)}“. Bitte den Kunden dazu angeben.`
            : "Zu diesem Kunden gibt es mehrere Projekte. Bitte wählen, zu welchem die Zeile gehört.";
          if (needsProject) problems.error("project.title", text);
          else problems.note("project.title", text);
        } else if (does("project")) {
          if (!title && !isSomebody) {
            problems.error("project.title", "Der Name des Projekts fehlt.");
          } else {
            const id = makeId(table.id, row.n, "project");
            projectId = id;
            const email = contact.emails[0] ?? "";
            // A second one of the same customer needs a name of its own.
            const mark = offered.length
              ? (serviceKey && serviceName(serviceKey)) ||
                serviceWord ||
                (job.day ? shownDay(job.day) : `${offered.length + 1}`)
              : "";
            const project: NewProject = {
              title: (title || [name, mark].filter(Boolean).join(", ")).slice(
                0,
                MANUAL_SUBMIT_LIMITS.title
              ),
              emailAddress: email,
              firstName: contact.firstName.slice(0, MANUAL_SUBMIT_LIMITS.name),
              lastName: (personName(contact)
                ? contact.lastName
                : contact.companyName
              ).slice(0, MANUAL_SUBMIT_LIMITS.name),
              phone: contact.phones[0] ?? "",
              address: (
                cell("project.address") ||
                contact.addresses[0]?.text ||
                ""
              ).slice(0, MANUAL_SUBMIT_LIMITS.address),
              note: cell("project.note").slice(0, MANUAL_SUBMIT_LIMITS.note),
              serviceKey: word("project.service", known.services),
              step: word("project.step", asNamed(known.steps)) ?? "",
              day: day("project.day"),
              contactId,
            };
            parts.push({
              target: "project",
              does: "create",
              id,
              data: project,
            });
            later.push(() =>
              addProject({ _id: id, name: project.title, contactId, ...job })
            );
          }
        } else if (needsProject) {
          problems.error(
            indexOf.has("project.title") ? "project.title" : null,
            "Dazu gibt es kein Projekt."
          );
        } else if (title) {
          problems.note(
            "project.title",
            "Dazu gibt es kein Projekt. Die Aufgabe steht für sich."
          );
        }
      }

      // --- Appointment -------------------------------------------------------
      if (does("booking") && cell("booking.day")) {
        const from = day("booking.day", true);
        const to = day("booking.end", true) ?? from;
        const teamId =
          word("booking.team", known.teams) ??
          options.teamId ??
          (known.teams.length === 1 ? known.teams[0].key : null);
        const days = from && to ? daysBetween(from, to, known.isWorkday) : [];
        if (from && to && to < from) {
          problems.error("booking.end", "Das Ende liegt vor dem Beginn.");
        } else if (days.length > MAX_BOOKING_DAYS) {
          problems.error(
            "booking.end",
            `Der Termin dauert länger als ${MAX_BOOKING_DAYS} Arbeitstage.`
          );
        } else if (!teamId) {
          problems.error("booking.team", "Das Montageteam fehlt.");
        } else if (projectId && days.length) {
          const taken = days.find((key) => busy.has(`${teamId}:${key}`));
          if (booked.has(projectId)) {
            problems.error(null, "Das Projekt hat schon einen Termin.");
          } else if (taken) {
            problems.error(
              "booking.day",
              `Das Montageteam ist am ${formatDay(taken)} schon verplant.`
            );
          } else {
            const project = projectId;
            later.push(() => {
              days.forEach((key) => busy.add(`${teamId}:${key}`));
              booked.add(project);
            });
            parts.push({
              target: "booking",
              does: "create",
              id: makeId(table.id, row.n, "booking"),
              data: { projectId, teamId, days },
            });
          }
        }
      } else if (does("booking") && !does("project")) {
        problems.error("booking.day", "Der Tag fehlt.");
      }

      // --- Task --------------------------------------------------------------
      if (does("task")) {
        const text = cell("task.title").replace(/\s+/g, " ");
        if (text) {
          const isLong = text.length > FREE_TASK_LIMITS.title;
          const answer = readYes(cell("task.done"));
          if (answer === null) {
            problems.note(
              "task.done",
              unreadable(cell("task.done"), "weder ja noch nein")
            );
          }
          parts.push({
            target: "task",
            does: "create",
            id: makeId(table.id, row.n, "task"),
            data: {
              title: text.slice(0, FREE_TASK_LIMITS.title),
              // What is too long for the title is not lost.
              note: [isLong ? text : "", cell("task.note")]
                .filter(Boolean)
                .join("\n\n")
                .slice(0, FREE_TASK_LIMITS.note),
              projectId,
              personId: word("task.person", [
                ...known.people,
                ...known.people.map(({ key, email }) => ({ key, name: email })),
              ]),
              due: day("task.due"),
              isDone: answer === true,
            },
          });
        } else if (targets.length === 1) {
          problems.error("task.title", "Hier steht nicht, was zu tun ist.");
        }
      }

      // --- Open invoice ------------------------------------------------------
      if (does("invoice")) {
        const planned = planInvoice(projectId, contact, name);
        if (planned) parts.push(planned);
      }
      return done(
        targets.includes("task") && !does("project")
          ? cell("task.title") || name
          : name || title
      );

      function planInvoice(
        project: string | null,
        customer: ContactData,
        customerName: string
      ): Part | null {
        const number = cell("invoice.number").replace(/\s+/g, " ");
        const [gross, open, paid] = [
          money("invoice.gross"),
          money("invoice.open"),
          money("invoice.paid"),
        ];
        const issued = day("invoice.day", true);
        const due = day("invoice.due");
        if (!number) problems.error("invoice.number", "Die Nummer fehlt.");
        else if (number.length > INVOICE_LIMITS.number) {
          problems.error("invoice.number", "Die Nummer ist zu lang.");
        } else if (numbers.has(wordKey(number))) {
          problems.error(
            "invoice.number",
            `Die Rechnung ${number} gibt es schon.`
          );
        }
        if (!cell("invoice.day")) {
          problems.error("invoice.day", "Das Rechnungsdatum fehlt.");
        }
        const cents = gross ?? (open !== null ? open + (paid ?? 0) : null);
        const openCents = open ?? (cents !== null ? cents - (paid ?? 0) : null);
        if (problems.isError) return null;
        if (cents === null || openCents === null) {
          problems.error("invoice.open", "Der Betrag fehlt.");
        } else if (cents <= 0 || openCents < 0 || openCents > cents) {
          problems.error(
            "invoice.open",
            "Der offene Betrag passt nicht zum Rechnungsbetrag."
          );
        } else if (!openCents) {
          problems.error("invoice.open", "Die Rechnung ist schon bezahlt.");
        } else if (due && due < issued!) {
          problems.error(
            "invoice.due",
            "Zu zahlen wäre sie vor dem Rechnungsdatum."
          );
        } else if (!project) {
          problems.error(null, "Der Kunde oder das Projekt dazu fehlt.");
        } else {
          later.push(() => numbers.add(wordKey(number)));
          return {
            target: "invoice",
            does: "create",
            id: makeId(table.id, row.n, "invoice"),
            data: {
              projectId: project,
              number,
              day: issued!,
              due,
              cents,
              paidCents: cents - openCents,
              recipient: [customerName, customer.addresses[0]?.text ?? ""]
                .filter(Boolean)
                .join("\n")
                .slice(0, INVOICE_LIMITS.recipient),
            },
          };
        }
        return null;
      }
    });
  };

  /** Dealer by dealer, with the rules of „Partner & Preise“. */
  function planArticles(
    table: ImportTable,
    rows: readonly PieceRow[],
    indexOf: ReadonlyMap<FieldKey, number>
  ) {
    const columnOf = (field: FieldKey) => {
      const index = indexOf.get(field);
      return index === undefined ? null : table.columns[index];
    };
    const byDealer = new Map<string | null, PieceRow[]>();
    const answer = new Map<
      number,
      {
        name: string;
        part?: Part;
        problem?: { field: FieldKey; text: string };
      }
    >();
    const dealerColumn = indexOf.get("article.dealer");
    for (const row of rows) {
      if (row.choice === "off") continue;
      const text =
        dealerColumn === undefined ? "" : (row.cells[dealerColumn] ?? "");
      const found = text
        ? findWord(table, "article.dealer", text, known.dealers)
        : table.options.partnerId;
      if (found === undefined) {
        answer.set(row.n, {
          name: "",
          problem: {
            field: "article.dealer",
            text: unreadable(text, "hier nicht bekannt"),
          },
        });
        continue;
      }
      const dealer = found || null;
      const list = byDealer.get(dealer);
      if (list) list.push(row);
      else byDealer.set(dealer, [row]);
    }
    byDealer.forEach((own, partnerId) => {
      const compared = compareRows(
        {
          columns: table.columns,
          rows: own.map(({ n, cells }) => ({ number: n, cells })),
        },
        {
          mapping: {
            name: columnOf("article.name") ?? columnOf("article.number"),
            price: columnOf("article.price"),
            number: columnOf("article.number"),
            unit: columnOf("article.unit"),
          },
          defaults: table.options,
          // „Neu anlegen“ or „Ergänzen“ at the row: the office has looked.
          accepted: own.filter(({ choice }) => choice).map(({ n }) => n),
        },
        known.articles.filter((article) => article.partnerId === partnerId)
      );
      if ("error" in compared) return;
      for (const row of compared.rows) {
        const name = row.name || row.number;
        if (row.state === "unclear" || row.cents === null) {
          answer.set(row.row, {
            name,
            problem: {
              field: "article.price",
              text: row.reason ?? "Kein Preis in der Liste.",
            },
          });
          continue;
        }
        const data = {
          partnerId,
          number: row.number,
          name: row.name || row.number,
          unit: row.unit,
          cents: row.cents,
        };
        answer.set(row.row, {
          name,
          part: row.articleId
            ? { target: "article", does: "change", id: row.articleId, data }
            : {
                target: "article",
                does: "create",
                id: makeId(table.id, row.row, "article"),
                data,
              },
        });
      }
    });
    return answer;
  }

  const inOrder = tables
    .map((entry, index) => ({ ...entry, index }))
    .filter(({ table }) => table.isOn && table.targets.length)
    .sort((a, b) => placeOf(a.table) - placeOf(b.table) || a.index - b.index);
  return inOrder.map(({ table, rows }) => ({
    table,
    rows: planTable(table, rows),
  }));
}

const asNamed = (names: readonly string[]): Named[] =>
  names.map((name) => ({ key: name, name }));

/** "" = answered: leave it; undefined: nobody knows. */
function findWord(
  { words }: ImportTable,
  field: FieldKey,
  text: string,
  options: readonly Named[]
): string | undefined {
  const key = wordKey(text);
  const answers = words[field];
  // A cell can also say „constructor“.
  if (answers && Object.prototype.hasOwnProperty.call(answers, key)) {
    return answers[key];
  }
  return options.find(({ name }) => wordKey(name) === key)?.key;
}

function daysBetween(
  from: string,
  to: string,
  isWorkday: (day: string) => boolean
): string[] {
  const days: string[] = [];
  for (let day = from; day <= to && days.length <= 100; day = addDays(day, 1)) {
    if (isWorkday(day)) days.push(day);
  }
  // Work on a Saturday: then the list means just that.
  return days.length || from > to ? days : [from];
}

function stateOf(parts: readonly Part[]): RowState {
  if (parts.some(({ does }) => does === "create")) return "new";
  return parts.some(({ does }) => does === "change") ? "added" : "same";
}

// --- For the preview ---------------------------------------------------------

const QUESTION_FIELDS = [
  "project.service",
  "project.step",
  "booking.team",
  "task.person",
  "article.dealer",
] as const satisfies readonly FieldKey[];

const optionsOf = (
  field: (typeof QUESTION_FIELDS)[number],
  known: Known
): Named[] => {
  switch (field) {
    case "project.service":
      return known.services;
    case "project.step":
      return asNamed(known.steps);
    case "booking.team":
      return known.teams;
    case "task.person":
      return known.people;
    case "article.dealer":
      return known.dealers;
  }
};

/** Words of the lists nobody has explained yet, the most frequent first. */
export function openQuestionsOf({
  tables,
  known,
}: Pick<PlanInput, "tables" | "known">): ImportQuestion[] {
  const questions: ImportQuestion[] = [];
  for (const { table, rows } of tables) {
    if (!table.isOn) continue;
    for (const field of QUESTION_FIELDS) {
      const index = table.mapping.indexOf(field);
      const options = optionsOf(field, known);
      // Nothing to choose from: there is nothing to ask.
      if (index < 0 || !options.length) continue;
      const found = new Map<string, { word: string; rows: number }>();
      for (const { cells, choice } of rows) {
        const word = (cells[index] ?? "").trim();
        if (!word || choice === "off" || !wordKey(word)) continue;
        if (findWord(table, field, word, options) !== undefined) continue;
        const entry = found.get(wordKey(word));
        if (entry) entry.rows += 1;
        else found.set(wordKey(word), { word: word.slice(0, 80), rows: 1 });
      }
      found.forEach((entry) => {
        questions.push({
          table: table.id,
          field,
          ...entry,
          options: options.map(({ key, name }) => ({ key, name })),
        });
      });
    }
  }
  return questions.sort((a, b) => b.rows - a.rows);
}

/** Of each thing, how many are made and how many changed. */
export function countTargets(planned: readonly Planned[]): TargetCounts {
  const counts: TargetCounts = {};
  const changed = new Set<string>();
  for (const { rows } of planned) {
    for (const { target, does, id } of rows.flatMap(({ parts }) => parts)) {
      if (does === "use") continue;
      const own = (counts[target] ??= { created: 0, changed: 0 });
      if (does === "create") {
        own.created += 1;
        // More of it in a later row is no change of something old.
        changed.add(id);
      } else if (!changed.has(id)) {
        own.changed += 1;
        changed.add(id);
      }
    }
  }
  return counts;
}

export function countRows(planned: readonly Planned[]) {
  const counts = { ...NO_ROWS };
  for (const { rows } of planned) {
    for (const { state } of rows) counts[state] += 1;
  }
  return counts;
}

/** What is missing before anything can be taken over. */
export function obstaclesOf(tables: readonly ImportTable[]): string[] {
  const on = tables.filter(({ isOn }) => isOn);
  if (!on.length) return ["Es ist keine Liste ausgewählt."];
  return on.flatMap((table) => {
    if (!table.targets.length) {
      return [`„${table.name}“: Bitte wählen, was das ist.`];
    }
    return table.targets.flatMap((target) =>
      MUST_HAVE[target].flatMap((oneOf) =>
        oneOf.some((key) => table.mapping.includes(key))
          ? []
          : [
              `„${table.name}“: Für „${IMPORT_TARGETS[target].name}“ fehlt die Spalte „${IMPORT_FIELDS[oneOf[0]].label}“.`,
            ]
      )
    );
  });
}

export function previewOf(
  input: PlanInput,
  {
    table,
    state,
    offset,
    limit,
  }: { table?: string; state?: RowState; offset: number; limit: number }
): ImportPreview {
  const obstacles = obstaclesOf(input.tables.map((entry) => entry.table));
  const planned = planImport(input);
  const questions = openQuestionsOf(input);
  const cells = new Map(
    input.tables.map((entry) => [
      entry.table.id,
      new Map(entry.rows.map((row) => [row.n, row])),
    ])
  );
  const fitting = planned.flatMap((entry) =>
    !table || entry.table.id === table
      ? entry.rows
          .filter((row) => !state || row.state === state)
          .map((row) => ({ table: entry.table.id, row }))
      : []
  );
  return {
    counts: countRows(planned),
    targets: countTargets(planned),
    rows: fitting.slice(offset, offset + limit).map((entry): PreviewRow => {
      const {
        n,
        state: rowState,
        problems,
        parts,
        twin,
        projects = [],
      } = entry.row;
      const row = cells.get(entry.table)?.get(n);
      return {
        table: entry.table,
        row: n,
        cells: row?.cells ?? [],
        ...(row?.place ? { place: row.place } : {}),
        ...(row?.isFixed ? { isFixed: true } : {}),
        state: rowState,
        problems,
        parts: parts.map(({ target, does }) => ({ target, does })),
        twin,
        choice: row?.choice ?? null,
        projects,
        project: row?.project ?? null,
      };
    }),
    total: fitting.length,
    questions: questions.slice(0, QUESTIONS_AT_ONCE),
    openQuestions: questions.length,
    obstacles,
  };
}
