/**
 * Everything the platform keeps for a company, in one list: what goes into
 * „Daten mitnehmen“ and how it reads there, and what becomes of it when the
 * company is closed for good. Server only.
 *
 * A new collection of companies belongs into this list; a test finds those
 * that are missing (__tests__/dataAreas.test.ts).
 */
import type { Model } from "mongoose";
import { ACCESS_RIGHT_LABELS } from "../auth/access";
import { STATE_NAMES, PAYMENT_STATE_NAMES } from "../billing/subscriptionRules";
import { LETTERS, PAYMENT_SOURCES } from "../closing/payments";
import { INVOICE_KINDS, invoiceTotals } from "../closing/invoice";
import { amount } from "../closing/invoiceExport";
import { CONTACT_KINDS } from "../daily/contacts";
import { TASK_STATES } from "../daily/tasks";
import Acceptance from "../db/models/acceptance";
import AccessRequest from "../db/models/accessRequest";
import AiUsage from "../db/models/aiUsage";
import Article from "../db/models/article";
import Asset from "../db/models/asset";
import AssistantChat from "../db/models/assistantChat";
import AssistantPastChat from "../db/models/assistantPastChat";
import AssistantUpload from "../db/models/assistantUpload";
import AuditLog from "../db/models/auditLog";
import AutomationRun from "../db/models/automationRun";
import BillOfMaterials from "../db/models/billOfMaterials";
import Booking from "../db/models/booking";
import Chat from "../db/models/chat";
import CheckNote from "../db/models/checkNote";
import CalculationValues from "../db/models/calculationValues";
import CompanyAvailability from "../db/models/companyAvailability";
import CompanyMember from "../db/models/companyMember";
import CompanySettings from "../db/models/companySettings";
import CompanySetup from "../db/models/companySetup";
import CompanyStart from "../db/models/companyStart";
import Contact from "../db/models/contact";
import CustomValues from "../db/models/customValues";
import DataExport from "../db/models/dataExport";
import DomainClaim from "../db/models/domainClaim";
import Equipment from "../db/models/equipment";
import EquipmentDay from "../db/models/equipmentDay";
import ExtraService from "../db/models/extraService";
import Failure from "../db/models/failure";
import FeatureSettings from "../db/models/featureSettings";
import FileAccess from "../db/models/fileAccess";
import FileRemoval from "../db/models/fileRemoval";
import Funding from "../db/models/funding";
import GuestAssignment from "../db/models/guestAssignment";
import HandoverFolder from "../db/models/handoverFolder";
import ImportEntry from "../db/models/importEntry";
import ImportMemory from "../db/models/importMemory";
import ImportPiece from "../db/models/importPiece";
import ImportRun from "../db/models/importRun";
import IncomingInvoice from "../db/models/incomingInvoice";
import HelpRequest from "../db/models/helpRequest";
import Invitation from "../db/models/invitation";
import Invoice from "../db/models/invoice";
import InvoiceCounter from "../db/models/invoiceCounter";
import InvoiceLetter from "../db/models/invoiceLetter";
import Item from "../db/models/item";
import JobRun from "../db/models/jobRun";
import LegalConsent from "../db/models/legalConsent";
import LegalText from "../db/models/legalText";
import MaterialRequest from "../db/models/materialRequest";
import Message from "../db/models/message";
import MessageRead from "../db/models/messageRead";
import MontageTeamApplication from "../db/models/montageTeamApplication";
import NewsItem from "../db/models/newsItem";
import Notice from "../db/models/notice";
import Offer from "../db/models/offer";
import OfferCounter from "../db/models/offerCounter";
import Partner from "../db/models/partner";
import Payment from "../db/models/payment";
import PersonalSetup from "../db/models/personalSetup";
import PriceMapping from "../db/models/priceMapping";
import ProcessHook from "../db/models/processHook";
import ProcessRun from "../db/models/processRun";
import ProcessStep from "../db/models/processStep";
import ProjectClosing from "../db/models/projectClosing";
import ProjectRequest from "../db/models/projectRequest";
import PvConfigurator from "../db/models/pvConfigurator";
import PvPriceList from "../db/models/pvPriceList";
import Qualification from "../db/models/qualification";
import Questionnaire from "../db/models/questionnaire";
import QuestionnaireDay from "../db/models/questionnaireDay";
import QuestionnaireVersion from "../db/models/questionnaireVersion";
import RateLimitCounter from "../db/models/rateLimitCounter";
import SearchEntry from "../db/models/searchEntry";
import MontageSettings from "../db/models/settings";
import ServicePicture from "../db/models/servicePicture";
import SettingsVersion from "../db/models/settingsVersion";
import SignedDocument from "../db/models/signedDocument";
import SimulatedAccount from "../db/models/simulatedAccount";
import Step from "../db/models/step";
import StepReminder from "../db/models/stepReminder";
import StepTemplate from "../db/models/stepTemplate";
import StepTemplateSettings from "../db/models/stepTemplateSettings";
import Submit from "../db/models/submit";
import Subscription from "../db/models/subscription";
import SubscriptionPayment from "../db/models/subscriptionPayment";
import SupportAccess from "../db/models/supportAccess";
import Task from "../db/models/task";
import Team from "../db/models/team";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import Vault from "../db/models/vault";
import WorkDocument from "../db/models/workDocument";
import WorkTime from "../db/models/workTime";
import { ACCEPTANCE_RESULTS } from "../documents/acceptance";
import { PAPER_KINDS } from "../documents/paperKinds";
import { SIGNED_KINDS } from "../documents/signatures";
import { GOODS_GROUPS, UNITS } from "../material/groups";
import { MATERIAL_STATES } from "../material/materialStatus";
import { PARTNER_KINDS } from "../material/partner";
import { offerTotals } from "../offers/lines";
import { OFFER_KINDS } from "../offers/offer";
import { EXTRA_STATES } from "../orders/extraServices";
import { isObject, readText } from "../platform/inputs";
import type { Totals } from "../platform/money";
import { RELEASE_STATE_LABELS } from "../platform/release";
import { QUALIFICATION_KINDS } from "../portal/guestRules";
import { RUN_STATES, STEP_STATES } from "../processes/run";
import { REQUEST_KINDS, REQUEST_STATES, REQUEST_TO } from "../requests/request";
import { INCOMING_STATES } from "../portal/settlement";
import { answerFiles, uploadedFileName } from "../storage/submitFiles";
import { SUBMIT_SOURCE_LABELS } from "../submits/submitSources";
import { KEPT_YEARS } from "./closing";
import { memberRecords } from "./dataPeople";
import { HELP_STATES } from "./helpRules";

/** How a value reads in the table. Without: by what it is. */
export type ColumnKind =
  | "euro"
  | "person"
  | "project"
  | "address"
  /** The name of a field, or the id of the person it is about. */
  | "fieldOrPerson"
  | Readonly<Record<string, string>>
  /** What is only worked out from the record: the sum of an invoice. */
  | ((value: unknown) => string);

/** Where the value is (through lists as well), its heading, how it reads. */
export type Column = readonly [path: string, name: string, kind?: ColumnKind];

/** A file that hangs in a record. */
export interface AreaFile {
  /** Inside the folder of the project. */
  folder: string;
  name: string;
  filePath: string;
}

export interface TakenAlong {
  columns: readonly Column[];
  /**
   * Fields that stay here, with dots: keys for other services, helpers of
   * the search. Never a field a person filled in.
   */
  without?: readonly string[];
  /** Files in the storage. */
  files?: (record: Record<string, unknown>) => AreaFile[];
  /** A file kept in the record itself. */
  bytes?: { path: string; name: string };
  /** Instead of the collection, if the records need something more. */
  records?: () => Promise<Record<string, unknown>[]>;
}

export interface DataArea {
  /** The first one reads and deletes; the others share its collection. */
  models: readonly [Model<any>, ...Model<any>[]];
  /** „Rechnungen“ */
  name: string;
  /** Goes into „Daten mitnehmen“, or why it does not. */
  export: TakenAlong | { not: string };
  /** When the company is closed for good. */
  end:
    | "delete"
    | {
        /** Why it stays, and for how long. */
        keep: string;
        /** These go nevertheless. */
        except?: Record<string, unknown>;
        /** Goes once the time is over; else it belongs to the operator. */
        forYears?: true;
      };
}

const INVOICES_STAY = `Rechnungen müssen ${KEPT_YEARS} Jahre aufbewahrt werden.`;
const OPERATOR_BOOKS =
  "Gehört zur Buchhaltung von SYNERGIE: was diese Firma bestellt und bezahlt hat.";

/** Name and path of files in a list or a single field. */
const filesAt =
  (path: string, folder: string) =>
  (record: Record<string, unknown>): AreaFile[] =>
    valuesAt(record, path).flatMap((file) =>
      isObject(file) && readText(file.filePath)
        ? [
            {
              folder,
              name: readText(file.name) || "Datei",
              filePath: readText(file.filePath),
            },
          ]
        : []
    );

/** Every value at a path with dots, through lists; without empty ones. */
export function valuesAt(value: unknown, path: string): unknown[] {
  return path
    .split(".")
    .reduce<unknown[]>(
      (values, part) =>
        values
          .flatMap((entry) => (Array.isArray(entry) ? entry : [entry]))
          .flatMap((entry) => {
            const next =
              entry instanceof Map
                ? entry.get(part)
                : isObject(entry)
                  ? entry[part]
                  : undefined;
            return next === undefined || next === null ? [] : [next];
          }),
      [value]
    )
    .flatMap((entry) => (Array.isArray(entry) ? entry : [entry]))
    .filter((entry) => entry !== undefined && entry !== null && entry !== "");
}

const both =
  (...lists: ((record: Record<string, unknown>) => AreaFile[])[]) =>
  (record: Record<string, unknown>) =>
    lists.flatMap((files) => files(record));

/** Own fields of the kind „Datei“, whatever they are called. */
const customFiles = (record: Record<string, unknown>): AreaFile[] =>
  Object.keys(isObject(record.values) ? record.values : {}).flatMap((key) =>
    filesAt(`values.${key}`, "Eigene Felder")(record)
  );

const namesOf = <T extends Record<string, object>>(
  labels: T,
  field: "label" | "name"
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(labels).map(([key, entry]) => [
      key,
      String((entry as Record<string, unknown>)[field]),
    ])
  );

const PROJECT: Column = ["submitId", "Projekt", "project"];
const CREATED: Column = ["createdAt", "Angelegt am"];
const RELEASE: Column = ["release.state", "Stand", RELEASE_STATE_LABELS];

const sumsOf = (total: (content: any) => Totals): Column[] =>
  (
    [
      ["Netto in Euro", "netCents"],
      ["Steuer in Euro", "taxCents"],
      ["Brutto in Euro", "grossCents"],
    ] as const
  ).map(([name, key]) => [
    "content",
    name,
    (content) => amount(total(content)[key]),
  ]);
const OFFER_SUMS = sumsOf(({ lines, tax }) => offerTotals(lines, tax));
/** What is left to pay with it, after earlier invoices. */
const INVOICE_SUMS = sumsOf((content) => invoiceTotals(content).due);
/** Only helps the search along. */
const SEARCH_HELP = ["words", "typoKeys"];

export const DATA_AREAS: readonly DataArea[] = [
  // --- Projects
  {
    models: [Submit],
    name: "Projekte",
    export: {
      columns: [
        ["_id", "Kennung"],
        ["_id", "Projekt", "project"],
        ["emailAddress", "E-Mail"],
        ["manual.phone", "Telefon"],
        ["manual.address", "Adresse"],
        ["services.name", "Leistung (Projekt)"],
        ["manual.services", "Leistungen"],
        ["manual.note", "Notiz"],
        ["source", "Woher", SUBMIT_SOURCE_LABELS],
        ["status.message", "Status"],
        CREATED,
      ],
      without: ["searchIndexedAt"],
      files: both(
        (record) =>
          answerFiles(record.data).map((file) => ({
            ...file,
            folder: "Fragebogen",
          })),
        filesAt("assets", "Projekt")
      ),
    },
    end: "delete",
  },
  {
    models: [Step],
    name: "Schritte",
    export: {
      columns: [
        PROJECT,
        ["order", "Reihenfolge"],
        ["title", "Schritt"],
        ["status.message", "Status"],
        ["dueDate", "Fällig am"],
        ["assigneeId", "Zuständig", "person"],
        ["tasks.title", "Aufgaben"],
        CREATED,
      ],
      files: (step) => {
        const folder = `Schritt ${readText(step.title)}`.trim();
        return [
          ...filesAt("assets", folder)(step),
          ...filesAt("tasks.photos", folder)(step),
        ];
      },
    },
    end: "delete",
  },
  {
    models: [Message],
    name: "Nachrichten",
    export: {
      columns: [
        PROJECT,
        CREATED,
        ["sentByUserId", "Von", "person"],
        ["message", "Nachricht"],
        ["assets.name", "Dateien"],
        ["deletedAt", "Gelöscht am"],
      ],
      without: ["clientId"],
      files: filesAt("assets", "Nachrichten"),
    },
    end: "delete",
  },
  {
    models: [Chat],
    name: "Unterhaltungen",
    export: {
      columns: [
        PROJECT,
        ["title", "Name"],
        ["description", "Beschreibung"],
        CREATED,
      ],
    },
    end: "delete",
  },
  {
    models: [Vault],
    name: "Ordner",
    export: {
      columns: [
        PROJECT,
        ["title", "Name"],
        ["description", "Beschreibung"],
        CREATED,
      ],
    },
    end: "delete",
  },
  {
    models: [Asset],
    name: "Dateien in Ordnern",
    export: {
      columns: [
        PROJECT,
        ["asset.name", "Datei"],
        ["description", "Beschreibung"],
        ["createdByUserId", "Von", "person"],
      ],
      files: filesAt("asset", "Ordner"),
    },
    end: "delete",
  },
  {
    models: [CustomValues],
    name: "Eigene Felder",
    export: {
      columns: [PROJECT, ["target", "Bei"], ["updatedAt", "Geändert am"]],
      files: customFiles,
    },
    end: "delete",
  },

  // --- Offers and money
  {
    models: [Offer],
    name: "Angebote",
    export: {
      columns: [
        ["number", "Nummer"],
        PROJECT,
        ["content.title", "Titel"],
        ["content.kind", "Art", OFFER_KINDS],
        ["content.recipient", "An", "address"],
        ["content.services.name", "Leistungen"],
        ["content.validUntil", "Gültig bis"],
        ...OFFER_SUMS,
        RELEASE,
        ["release.version", "Fassung"],
        ["sentTo", "Gesendet an"],
        ["answer.accepted", "Angenommen"],
        ["answer.name", "Antwort von"],
        ["answer.at", "Antwort am"],
        ["answer.reason", "Grund"],
        CREATED,
      ],
      files: filesAt("pdf", "Angebote"),
    },
    end: "delete",
  },
  {
    models: [Invoice],
    name: "Rechnungen",
    export: {
      columns: [
        ["number", "Nummer"],
        ["issuedOn", "Datum"],
        PROJECT,
        ["content.kind", "Art", INVOICE_KINDS],
        ["content.title", "Titel"],
        ["content.recipient", "An", "address"],
        ["content.serviceFrom", "Leistung von"],
        ["content.serviceTo", "Leistung bis"],
        ["content.lines.description", "Zeilen"],
        ...INVOICE_SUMS,
        ["content.paymentDays", "Zahlungsziel in Tagen"],
        RELEASE,
        ["cancelledBy.number", "Storniert mit"],
        ["paidAt", "Bezahlt am"],
      ],
      files: filesAt("pdf", "Rechnungen"),
    },
    end: {
      keep: INVOICES_STAY,
      except: { "release.state": "draft" },
      forYears: true,
    },
  },
  {
    models: [Payment],
    name: "Zahlungen",
    export: {
      columns: [
        ["day", "Tag"],
        PROJECT,
        ["cents", "Betrag in Euro", "euro"],
        ["source", "Woher", PAYMENT_SOURCES],
        ["note", "Notiz"],
        ["byName", "Eingetragen von"],
      ],
      without: ["bankKey"],
    },
    end: { keep: INVOICES_STAY, forYears: true },
  },
  {
    models: [InvoiceLetter],
    name: "Mahnungen",
    export: {
      columns: [
        ["at", "Gesendet am"],
        PROJECT,
        ["kind", "Art", LETTERS],
        ["to", "An"],
        ["chargeCents", "Mahnspesen in Euro", "euro"],
        ["termDay", "Zahlbar bis"],
        ["byName", "Von"],
      ],
    },
    end: { keep: INVOICES_STAY, forYears: true },
  },
  {
    models: [IncomingInvoice],
    name: "Eingangsrechnungen",
    export: {
      columns: [
        ["number", "Nummer"],
        ["issuedOn", "Datum"],
        ["dueOn", "Fällig am"],
        ["issuer.name", "Von"],
        PROJECT,
        ["content.title", "Titel"],
        ...INVOICE_SUMS,
        ["state", "Stand", namesOf(INCOMING_STATES, "name")],
        ["paidOn", "Bezahlt am"],
        ["cancelledBy", "Storniert mit"],
      ],
    },
    end: { keep: INVOICES_STAY, forYears: true },
  },
  {
    models: [InvoiceCounter],
    name: "Zähler für Rechnungsnummern",
    export: { not: "Nur ein Zähler; die Nummern stehen auf den Rechnungen." },
    end: { keep: INVOICES_STAY, forYears: true },
  },
  {
    models: [OfferCounter],
    name: "Zähler für Angebotsnummern",
    export: { not: "Nur ein Zähler; die Nummern stehen auf den Angeboten." },
    end: "delete",
  },

  // --- Work
  {
    models: [Booking],
    name: "Montagetermine",
    export: {
      columns: [
        ["startDate", "Von"],
        ["endDate", "Bis"],
        ["inquiryId", "Projekt", "project"],
        ["customerName", "Kunde"],
        ["phone", "Telefon"],
        ["email", "E-Mail"],
        ["address", "Adresse"],
        ["kWp", "kWp"],
        ["components", "Komponenten"],
        // Only if the appointment is for a part of the work.
        ["serviceKeys", "Leistungen"],
        [
          "status",
          "Stand",
          {
            reserved: "Reserviert",
            confirmed: "Bestätigt",
            expired: "Verfallen",
            cancelled: "Abgesagt",
          },
        ],
        CREATED,
      ],
      without: ["geo", "calendarSequence"],
    },
    end: "delete",
  },
  {
    models: [Team],
    name: "Montageteams",
    export: {
      columns: [
        ["name", "Name"],
        ["active", "Aktiv"],
        ["capabilities", "Kann"],
        CREATED,
      ],
      // Whoever has the address of a calendar can read it.
      without: ["icsToken", "externalCalendarUrl", "externalSyncError"],
    },
    end: "delete",
  },
  {
    models: [TeamDayOccupancy],
    name: "Belegte Tage der Teams",
    export: {
      columns: [
        ["dateKey", "Tag"],
        ["type", "Art"],
        ["reason", "Grund"],
      ],
    },
    end: "delete",
  },
  {
    models: [Equipment],
    name: "Geräte",
    export: {
      columns: [
        ["name", "Name"],
        ["active", "Aktiv"],
      ],
    },
    end: "delete",
  },
  {
    models: [EquipmentDay],
    name: "Belegte Tage der Geräte",
    export: {
      columns: [["dateKey", "Tag"], PROJECT],
    },
    end: "delete",
  },
  {
    models: [WorkTime],
    name: "Arbeitszeiten",
    export: {
      columns: [
        ["day", "Tag"],
        PROJECT,
        ["names", "Wer"],
        ["persons", "Personen"],
        ["from", "Von"],
        ["to", "Bis"],
        ["breakMinutes", "Pause in Minuten"],
        ["km", "Kilometer"],
        ["note", "Notiz"],
        ["createdBy", "Eingetragen von", "person"],
      ],
    },
    end: "delete",
  },
  {
    models: [ExtraService],
    name: "Zusatzleistungen",
    export: {
      columns: [
        ["day", "Tag"],
        PROJECT,
        ["what", "Was"],
        ["persons", "Personen"],
        ["hours", "Stunden je Person"],
        ["material", "Material"],
        ["km", "Kilometer"],
        ["state", "Stand", EXTRA_STATES],
        ["price.cents", "Preis in Euro", "euro"],
        ["confirmed.name", "Bestätigt von"],
        ["confirmed.at", "Bestätigt am"],
        ["createdBy", "Eingetragen von", "person"],
      ],
      files: filesAt("photos", "Zusatzleistungen"),
    },
    end: "delete",
  },
  {
    models: [Task],
    name: "Aufgaben",
    export: {
      columns: [
        ["title", "Aufgabe"],
        ["note", "Notiz"],
        PROJECT,
        ["assigneeId", "Zuständig", "person"],
        ["dueDate", "Fällig am"],
        ["state", "Stand", TASK_STATES],
        ["doneAt", "Erledigt am"],
        ["doneBy", "Erledigt von", "person"],
        CREATED,
      ],
      without: SEARCH_HELP,
      files: filesAt("photos", "Aufgaben"),
    },
    end: "delete",
  },
  {
    models: [ProjectRequest],
    name: "Angefordertes",
    export: {
      columns: [
        ["title", "Was"],
        PROJECT,
        ["kind", "Art", REQUEST_KINDS],
        ["to", "Von wem", REQUEST_TO],
        ["toUserId", "Person", "person"],
        ["dueDate", "Bis"],
        ["state", "Stand", REQUEST_STATES],
        ["answer.text", "Antwort"],
        ["answer.at", "Abgegeben am"],
        ["createdByUserId", "Angefordert von", "person"],
        CREATED,
      ],
      // What nobody has handed over yet.
      without: ["drafts"],
      files: filesAt("answer.files", "Angefordertes"),
    },
    end: "delete",
  },

  // --- Papers
  {
    models: [WorkDocument],
    name: "Unterlagen",
    export: {
      columns: [
        PROJECT,
        ["kind", "Art", namesOf(PAPER_KINDS, "label")],
        RELEASE,
        CREATED,
        ["updatedAt", "Geändert am"],
      ],
      files: both(
        filesAt("pdf", "Unterlagen"),
        filesAt("photos.file", "Unterlagen")
      ),
    },
    end: "delete",
  },
  {
    models: [HandoverFolder],
    name: "Abschlussmappen",
    export: {
      columns: [PROJECT, RELEASE, CREATED],
      files: (folder) =>
        valuesAt(folder, "items").flatMap((item) =>
          isObject(item) && readText(item.filePath)
            ? [
                {
                  folder: "Abschlussmappe",
                  name: uploadedFileName(readText(item.filePath)),
                  filePath: readText(item.filePath),
                },
              ]
            : []
        ),
    },
    end: "delete",
  },
  {
    models: [Acceptance],
    name: "Abnahmen",
    export: {
      columns: [
        ["day", "Tag"],
        PROJECT,
        ["place", "Ort"],
        ["people", "Anwesend"],
        ["result", "Ergebnis", ACCEPTANCE_RESULTS],
        ["remarks", "Anmerkungen"],
        ["defects.text", "Mängel"],
        ["signedAt", "Unterschrieben am"],
      ],
      files: filesAt("defects.photos", "Abnahme"),
    },
    end: "delete",
  },
  {
    models: [SignedDocument],
    name: "Unterschriebenes",
    export: {
      columns: [
        ["signedAt", "Unterschrieben am"],
        PROJECT,
        ["kind", "Art", SIGNED_KINDS],
        ["content.title", "Titel"],
        ["signatures.name", "Unterschrieben von"],
        ["place", "Ort"],
      ],
      files: both(
        filesAt("pdf", "Unterschrieben"),
        filesAt("content.parts.photos", "Unterschrieben")
      ),
    },
    end: "delete",
  },
  {
    models: [ProjectClosing],
    name: "Projektabschlüsse",
    export: {
      columns: [PROJECT, ["closedAt", "Abgeschlossen am"], CREATED],
    },
    end: "delete",
  },

  // --- People and companies one works with
  {
    models: [Contact],
    name: "Kontakte",
    export: {
      columns: [
        ["kind", "Art", CONTACT_KINDS],
        ["companyName", "Firma"],
        ["firstName", "Vorname"],
        ["lastName", "Nachname"],
        ["emails", "E-Mail"],
        ["phones", "Telefon"],
        ["addresses.text", "Adresse", "address"],
        ["people.name", "Ansprechpersonen"],
        ["tags", "Merkmale"],
        ["note", "Notiz"],
        CREATED,
      ],
      without: [...SEARCH_HELP, "phoneKeys", "sortKey", "name", "apartFrom"],
    },
    end: "delete",
  },
  {
    models: [Partner],
    name: "Partner",
    export: {
      columns: [
        ["kind", "Art", PARTNER_KINDS],
        ["name", "Name"],
        ["contactName", "Ansprechperson"],
        ["email", "E-Mail"],
        ["phone", "Telefon"],
        ["link", "Portal"],
        ["goodsGroups", "Waren", GOODS_GROUPS],
        ["note", "Notiz"],
        ["active", "Aktiv"],
      ],
    },
    end: "delete",
  },
  {
    models: [GuestAssignment],
    name: "Vergebene Aufträge",
    export: {
      columns: [
        PROJECT,
        ["emailAddress", "An"],
        ["scope", "Umfang"],
        ["from", "Von"],
        ["to", "Bis"],
        ["amountCents", "Betrag in Euro", "euro"],
        ["projectNumber", "Projektnummer"],
        ["acceptedAt", "Angenommen am"],
        ["endedAt", "Beendet am"],
      ],
      // The people of the other company belong to that one.
      without: ["people", "keptOut", "guestCompanyId"],
    },
    end: "delete",
  },
  {
    models: [CompanyMember],
    name: "Mitarbeiter",
    export: {
      columns: [
        ["firstName", "Vorname"],
        ["lastName", "Nachname"],
        ["emailAddress", "E-Mail"],
        ["phoneNumber", "Telefon"],
        ["active", "Gehört dazu"],
        ["accessRights", "Rechte", ACCESS_RIGHT_LABELS],
      ],
      // With their names, which are not in this collection.
      records: memberRecords,
    },
    end: "delete",
  },
  {
    models: [Invitation],
    name: "Einladungen",
    export: {
      columns: [
        ["emailAddress", "E-Mail"],
        PROJECT,
        [
          "status",
          "Stand",
          {
            pending: "Offen",
            accepted: "Angenommen",
            revoked: "Zurückgezogen",
          },
        ],
        ["lastSentAt", "Gesendet am"],
      ],
      without: ["clerkInvitationId", "invitedBy.userId"],
    },
    end: "delete",
  },
  {
    models: [AccessRequest],
    name: "Zugriffsanfragen",
    export: {
      columns: [
        ["requestedAt", "Am"],
        PROJECT,
        ["emailAddress", "Von"],
        ["message", "Nachricht"],
        [
          "status",
          "Stand",
          { pending: "Offen", approved: "Erlaubt", denied: "Abgelehnt" },
        ],
      ],
      without: ["decidedBy.userId"],
    },
    end: "delete",
  },
  {
    models: [MontageTeamApplication],
    name: "Bewerbungen als Montageteam",
    export: {
      columns: [
        ["companyName", "Firma"],
        ["contactName", "Name"],
        ["email", "E-Mail"],
        ["phone", "Telefon"],
        ["memberCount", "Personen"],
        ["note", "Notiz"],
        CREATED,
      ],
      without: ["userId"],
    },
    end: "delete",
  },
  {
    models: [Qualification],
    name: "Nachweise",
    export: {
      columns: [
        ["name", "Name"],
        ["kind", "Art", QUALIFICATION_KINDS],
        ["validUntil", "Gültig bis"],
        ["file.name", "Datei"],
      ],
      bytes: { path: "file.bytes", name: "file.name" },
    },
    end: "delete",
  },

  // --- Material and prices
  {
    models: [Article],
    name: "Artikel",
    export: {
      columns: [
        ["number", "Nummer"],
        ["name", "Name"],
        ["goodsGroup", "Ware", GOODS_GROUPS],
        ["unit", "Einheit", UNITS],
        ["price.cents", "Preis in Euro", "euro"],
        ["price.asOf", "Preis vom"],
        ["price.source", "Preis woher"],
        ["active", "Aktiv"],
      ],
    },
    end: "delete",
  },
  {
    models: [PriceMapping],
    name: "Spalten der Preislisten",
    export: { columns: [["updatedAt", "Geändert am"]] },
    end: "delete",
  },
  {
    models: [BillOfMaterials],
    name: "Stücklisten",
    export: {
      columns: [
        PROJECT,
        ["lines.name", "Material"],
        ["lines.state", "Stand", MATERIAL_STATES],
        ["updatedAt", "Geändert am"],
      ],
    },
    end: "delete",
  },
  {
    models: [MaterialRequest],
    name: "Materialanfragen",
    export: {
      columns: [
        PROJECT,
        ["partnerName", "An"],
        ["lines.name", "Material"],
        ["text.subject", "Betreff"],
        RELEASE,
        ["answer.note", "Antwort"],
        CREATED,
      ],
    },
    end: "delete",
  },
  {
    models: [Funding],
    name: "Förderungen",
    export: {
      columns: [
        ["measure", "Förderung"],
        ["agency", "Stelle"],
        ["audience", "Für wen"],
        ["amount", "Betrag"],
        ["requirements", "Voraussetzungen"],
        ["validUntil", "Gültig bis"],
        ["asOf", "Stand"],
      ],
    },
    end: "delete",
  },

  // --- What the company set up
  {
    models: [
      CompanySettings,
      // They all share one collection, each with one document in it.
      CalculationValues,
      CompanyAvailability,
      CompanySetup,
      CompanyStart,
      FeatureSettings,
      MontageSettings,
      PvPriceList,
      StepTemplateSettings,
    ],
    name: "Einstellungen",
    export: { columns: [["_id", "Welche"]] },
    end: "delete",
  },
  {
    models: [ServicePicture],
    name: "Beispielbilder",
    export: {
      columns: [["file.name", "Datei"], CREATED],
      bytes: { path: "file.bytes", name: "file.name" },
    },
    end: "delete",
  },
  {
    models: [SettingsVersion],
    name: "Frühere Einstellungen",
    export: {
      columns: [
        ["at", "Am"],
        ["area", "Bereich"],
        ["by", "Von", "person"],
      ],
    },
    end: "delete",
  },
  {
    models: [StepTemplate],
    name: "Vorlagen",
    export: {
      columns: [
        ["name", "Name"],
        ["description", "Beschreibung"],
        ["steps.title", "Schritte"],
      ],
    },
    end: "delete",
  },
  {
    models: [Questionnaire],
    name: "Fragebögen",
    export: {
      columns: [
        ["name", "Name"],
        ["slug", "Adresse"],
        ["publishedAt", "Veröffentlicht am"],
        ["websites", "Websites"],
        CREATED,
      ],
    },
    end: "delete",
  },
  {
    models: [QuestionnaireVersion],
    name: "Fassungen der Fragebögen",
    export: {
      columns: [
        ["version", "Fassung"],
        ["publishedAt", "Veröffentlicht am"],
        ["publishedBy", "Von", "person"],
      ],
    },
    end: "delete",
  },
  {
    models: [QuestionnaireDay],
    name: "Zahlen der Fragebögen",
    export: {
      columns: [
        ["day", "Tag"],
        ["opened", "Geöffnet"],
        ["started", "Begonnen"],
        ["submitted", "Abgeschickt"],
      ],
    },
    end: "delete",
  },
  {
    models: [PvConfigurator],
    name: "PV-Konfiguratoren",
    export: {
      columns: [
        ["name", "Name"],
        ["pricesAt", "Preise vom"],
      ],
    },
    end: "delete",
  },
  {
    models: [Item],
    name: "Einträge",
    export: {
      columns: [
        ["name", "Name"],
        ["description", "Beschreibung"],
      ],
    },
    end: "delete",
  },

  // --- Who did what
  {
    models: [AuditLog],
    name: "Änderungsprotokoll",
    export: {
      columns: [
        ["createdAt", "Am"],
        ["actor.dbUserId", "Von", "person"],
        ["label", "Was"],
        ["changes.key", "Geändert", "fieldOrPerson"],
        PROJECT,
      ],
      // The id at the login service says nothing to anybody.
      without: ["actor.userId", "expiresAt"],
    },
    end: "delete",
  },
  {
    models: [FileAccess],
    name: "Geöffnete Dateien",
    export: {
      columns: [
        ["lastAt", "Zuletzt am"],
        ["dbUserId", "Von", "person"],
        PROJECT,
        ["fileName", "Datei"],
        ["count", "Wie oft an diesem Tag"],
      ],
      without: ["expiresAt"],
    },
    end: "delete",
  },
  {
    models: [AutomationRun],
    name: "Ausgeführte Regeln",
    export: {
      columns: [["at", "Am"], PROJECT, ["results.text", "Was geschah"]],
    },
    end: "delete",
  },
  {
    models: [ProcessRun],
    name: "Abläufe in Projekten",
    export: {
      columns: [
        ["name", "Ablauf"],
        PROJECT,
        ["state", "Stand", RUN_STATES],
        ["startedAt", "Begonnen am"],
        ["endedAt", "Beendet am"],
        ["startedBy", "Gestartet von", "person"],
        ["facts.text", "Zusammenfassung"],
        ["note", "Hinweis"],
      ],
      // What it was told to do stands in the settings.
      without: ["lease", "liveKey", "occasion", "blocks"],
    },
    end: "delete",
  },
  {
    models: [ProcessStep],
    name: "Was Abläufe getan haben",
    export: {
      columns: [
        ["at", "Am"],
        PROJECT,
        ["state", "Stand", STEP_STATES],
        ["text", "Was geschah"],
        ["deeds.text", "Im Einzelnen"],
      ],
    },
    end: "delete",
  },
  {
    models: [ProcessHook],
    name: "Andere Programme in Abläufen",
    export: {
      columns: [
        ["kind", "Richtung", { in: "herein", out: "hinaus" }],
        CREATED,
        ["lastUsedAt", "Zuletzt benutzt am"],
      ],
      // Keys.
      without: ["nonce", "addressHash"],
    },
    end: "delete",
  },
  {
    models: [AiUsage],
    name: "Verbrauch der Texterkennung",
    export: {
      columns: [
        ["month", "Monat"],
        ["feature", "Wofür"],
        ["calls", "Aufrufe"],
      ],
    },
    end: "delete",
  },
  {
    models: [SupportAccess],
    name: "Zugänge für Hilfe",
    export: {
      columns: [
        ["createdAt", "Von"],
        ["until", "Bis"],
        ["endedAt", "Beendet am"],
        ["grantedBy", "Erlaubt von", "person"],
      ],
      without: ["visits"],
    },
    end: "delete",
  },
  {
    models: [HelpRequest],
    name: "Fragen an SYNERGIE",
    export: {
      columns: [
        ["createdAt", "Gefragt am"],
        ["askedBy", "Von", "person"],
        ["state", "Stand", HELP_STATES],
        ["entries.text", "Geschrieben"],
        ["page", "Seite"],
        ["problem", "Fehlercode"],
      ],
    },
    end: "delete",
  },
  {
    models: [NewsItem],
    name: "Neuigkeiten",
    export: { not: "Schreibt nur der Betreiber, für alle zu lesen." },
    end: "delete",
  },

  // --- The contract with the operator
  {
    models: [Subscription],
    name: "Abo",
    export: {
      columns: [
        ["planName", "Paket"],
        ["state", "Stand", STATE_NAMES],
        ["persons", "Personen"],
        ["startedAt", "Seit"],
        ["periodEnd", "Läuft bis"],
        ["cancelledAt", "Gekündigt am"],
      ],
      without: [
        "customerId",
        "subscriptionId",
        "checkoutId",
        "openInvoice.url",
        "uidCheck.requestId",
        "notices",
        "mode",
      ],
    },
    end: { keep: OPERATOR_BOOKS },
  },
  {
    models: [SubscriptionPayment],
    name: "Rechnungen für das Abo",
    export: {
      columns: [
        ["number", "Nummer"],
        ["issuedAt", "Datum"],
        ["text", "Wofür"],
        ["netCents", "Netto in Euro", "euro"],
        ["taxCents", "Steuer in Euro", "euro"],
        ["grossCents", "Brutto in Euro", "euro"],
        ["state", "Stand", PAYMENT_STATE_NAMES],
        ["paidAt", "Bezahlt am"],
      ],
      without: ["url", "invoiceId", "mode"],
    },
    end: { keep: OPERATOR_BOOKS },
  },
  {
    models: [LegalConsent],
    name: "Zustimmungen",
    export: {
      columns: [
        ["label", "Fassung"],
        ["toldAt", "Informiert am"],
        ["acceptedAt", "Zugestimmt am"],
        ["acceptedName", "Von"],
      ],
    },
    end: {
      keep: "Der Nachweis, über welche Bedingungen die Firma informiert war und welchen sie zugestimmt hat.",
    },
  },

  // --- Helpers without anything of their own
  {
    models: [LegalText],
    name: "Texte der Bedingungen",
    export: {
      not: "Hat nur der Betreiber; Sie finden sie unter Einstellungen → Rechtliches.",
    },
    end: "delete",
  },
  {
    models: [PersonalSetup],
    name: "Persönliche Einstellungen",
    export: {
      not: "Gehört der einzelnen Person: wie ihre Startseite aussieht und worüber sie Bescheid bekommt.",
    },
    end: "delete",
  },
  {
    models: [Notice],
    name: "Mitteilungen",
    export: {
      not: "Nur Hinweise an einzelne Personen auf etwas, das anderswo steht.",
    },
    end: "delete",
  },
  {
    models: [AssistantChat],
    name: "Gespräche mit dem Assistenten",
    export: {
      not: "Gehören der einzelnen Person; sie lädt sie im Assistenten unter „Frühere Gespräche“ selbst herunter. Wie lange sie bleiben, steht unter Einstellungen → Claude. Was daraus wurde, steht in den Projekten.",
    },
    end: "delete",
  },
  {
    models: [AssistantPastChat],
    name: "Frühere Gespräche mit dem Assistenten",
    export: {
      not: "Wie die Gespräche, die gerade laufen: Sie gehören der einzelnen Person.",
    },
    end: "delete",
  },
  {
    models: [AssistantUpload],
    name: "Dateien beim Assistenten, noch nicht abgelegt",
    export: {
      not: "Sieht nur, wer sie hochgeladen hat, bis sie im Projekt liegen. Was niemand einsortiert, wird nach 30 Tagen gelöscht.",
    },
    end: "delete",
  },
  {
    models: [MessageRead],
    name: "Gelesene Nachrichten",
    export: { not: "Nur, wie weit eine Person gelesen hat." },
    end: "delete",
  },
  {
    models: [CheckNote],
    name: "Ausgeblendete Hinweise",
    export: { not: "Nur, welchen Hinweis jemand weggeklickt hat." },
    end: "delete",
  },
  {
    models: [StepReminder],
    name: "Verschickte Erinnerungen",
    export: { not: "Nur, damit niemand zweimal erinnert wird." },
    end: "delete",
  },
  {
    models: [SearchEntry],
    name: "Verzeichnis der Suche",
    export: { not: "Aus den anderen Daten berechnet." },
    end: "delete",
  },
  {
    models: [Failure],
    name: "Fehler im Hintergrund",
    export: { not: "Für die Technik; ohne Inhalte und nach 30 Tagen weg." },
    end: "delete",
  },
  {
    models: [DomainClaim],
    name: "Eigene Adressen",
    export: {
      not: "Enthält Schlüssel; Ihre Adressen stehen in den Firmendaten.",
    },
    end: "delete",
  },
  {
    models: [ImportRun],
    name: "Importierte Listen",
    export: {
      not: "Ihre eigenen Listen, auf dem Weg hierher. Was daraus wurde, steht bei den Kontakten, Projekten, Artikeln, Terminen, Aufgaben und Rechnungen.",
    },
    end: "delete",
  },
  {
    models: [ImportPiece],
    name: "Zeilen importierter Listen",
    export: { not: "Gehören zu den importierten Listen." },
    end: "delete",
  },
  {
    models: [ImportEntry],
    name: "Was ein Import angelegt hat",
    export: { not: "Nur, damit sich ein Import zurücknehmen lässt." },
    end: "delete",
  },
  {
    models: [ImportMemory],
    name: "Gemerkte Spalten beim Importieren",
    export: { not: "Nur, welche Überschrift zu welchem Feld gehört." },
    end: "delete",
  },
  {
    models: [DataExport],
    name: "Mitgenommene Daten",
    export: { not: "Das sind diese Pakete selbst." },
    end: "delete",
  },
  {
    models: [SimulatedAccount],
    name: "Testzahlungen",
    export: { not: "Gibt es nur zum Ausprobieren." },
    end: "delete",
  },
  {
    models: [JobRun],
    name: "Gelaufene Hintergrundaufgaben",
    export: { not: "Für die Technik, ohne Inhalte." },
    end: "delete",
  },
  {
    models: [RateLimitCounter],
    name: "Zähler gegen zu viele Versuche",
    export: { not: "Für die Technik, ohne Inhalte." },
    end: "delete",
  },
  {
    models: [FileRemoval],
    name: "Dateien, die gelöscht werden",
    export: { not: "Diese Dateien gibt es schon nicht mehr." },
    end: { keep: "Wird leer, sobald die Dateien gelöscht sind." },
  },
];
