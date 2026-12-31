/**
 * What the company keeps about a contact: to tell them („Auskunft“), and
 * what goes and what has to stay when they ask to be forgotten. Server only.
 */
import { Types } from "mongoose";
import { emailAddressRegex, submitHeading } from "../auth/invitations";
import { fieldsFor, valueText } from "../builder/customFields";
import { deleteValues, loadValues } from "../builder/customValueStore";
import { loadSetup } from "../builder/setupStore";
import Booking from "../db/models/booking";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import Message from "../db/models/message";
import OfferModel, { type OfferInterface } from "../db/models/offer";
import Payment from "../db/models/payment";
import SignedDocument from "../db/models/signedDocument";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { answersText } from "../documents/answersText";
import { offerTotals } from "../offers/lines";
import { toOffer } from "../offers/offerStore";
import { companyPdf } from "../pdf/companyPdf";
import { type Html, lines as textLines, markup } from "../pdf/html";
import { table } from "../pdf/layout";
import { DeletionRefused } from "../platform/deletionStep";
import { formatDay, todayInVienna } from "../platform/inputs";
import { formatCents } from "../platform/money";
import { deleteSubmitWithBookings } from "../scheduling/booking";
import { invoiceName, invoiceTotals } from "../closing/invoice";
import { toInvoice } from "../closing/invoiceStore";
import {
  CONTACT_KINDS,
  type ContactData,
  contactName,
  personName,
} from "./contacts";
import { eraseContact, type StoredContact } from "./contactStore";

const dayOf = (at: Date | string): string =>
  formatDay(todayInVienna(new Date(at)));

export interface PrivacyProject {
  _id: string;
  title: string;
  /** Day it came in, ready to read. */
  day: string;
  /** Why it has to stay; null: it can go. */
  kept: string | null;
}

export interface PrivacyReport {
  projects: PrivacyProject[];
  /** What there is, in the words of the page. */
  counts: { label: string; count: number }[];
  /** They have a login, which belongs to them and not to the company. */
  hasAccount: boolean;
}

interface StoredSubmit {
  _id: Types.ObjectId;
  title?: string | null;
  data?: unknown;
  manual?: unknown;
  createdAt: Date;
}

/** Everything about the contact, once from the database. */
async function collect(contactId: string, contact: ContactData) {
  const submits = await Submit.find(
    { contactId },
    "title data manual createdAt"
  )
    .sort({ createdAt: 1 })
    .lean<StoredSubmit[]>();
  const ids = submits.map(({ _id }) => _id);
  const users = contact.emails.length
    ? await User.find(
        {
          $or: contact.emails.map((email) => ({
            emailAddress: emailAddressRegex(email),
          })),
        },
        "createdUserAuthId"
      ).lean<{ _id: unknown; createdUserAuthId?: string | null }[]>()
    : [];
  const [
    offers,
    invoices,
    messages,
    bookings,
    payments,
    signed,
    setup,
    values,
  ] = await Promise.all([
      OfferModel.find({
        submitId: { $in: ids },
        // Drafts were never sent, they say nothing the person gave.
        "release.state": { $ne: "draft" },
      })
        .sort({ createdAt: 1 })
        .lean<OfferInterface[]>(),
      InvoiceModel.find({
        submitId: { $in: ids },
        "release.state": { $ne: "draft" },
      })
        .sort({ createdAt: 1 })
        .lean<InvoiceInterface[]>(),
      Message.find(
        {
          submitId: { $in: ids },
          sentByUserId: { $in: users.map(({ _id }) => _id) },
          deletedAt: null,
        },
        "message createdAt"
      )
        .sort({ createdAt: 1 })
        .limit(2_000)
        .lean<{ message?: string; createdAt: Date }[]>(),
      Booking.find(
        { inquiryId: { $in: ids }, status: "confirmed" },
        "startDate endDate"
      ).lean<{ startDate: string; endDate: string }[]>(),
      Payment.find({ submitId: { $in: ids } }, "day cents note")
        .sort({ day: 1 })
        .lean<{ day: string; cents: number; note?: string }[]>(),
      SignedDocument.find(
        { submitId: { $in: ids } },
        "content.title signedAt signatures.name"
      )
        .sort({ signedAt: 1 })
        .lean<
          {
            content: { title: string };
            signedAt: Date;
            signatures: { name: string }[];
          }[]
        >(),
      loadSetup("customFields"),
      loadValues("contact", contactId),
    ]);
  return {
    submits,
    offers: offers.map(toOffer),
    invoices: invoices.map(toInvoice),
    messages: messages.filter(({ message }) => !!message),
    bookings,
    payments,
    signed,
    own: fieldsFor(setup, "contact", "admin").flatMap((field) => {
      const text = valueText(field, values[field.id]);
      return text ? [[field.label, text] as const] : [];
    }),
    hasAccount: users.some((user) => !!user.createdUserAuthId),
  };
}

export async function privacyReport({
  _id,
  contact,
}: StoredContact): Promise<PrivacyReport> {
  const found = await collect(_id, contact);
  const kept = new Set(found.invoices.map(({ submitId }) => submitId));
  return {
    projects: found.submits.map((submit) => ({
      _id: String(submit._id),
      title: submitHeading(submit),
      day: dayOf(submit.createdAt),
      kept: kept.has(String(submit._id))
        ? "Freigegebene Rechnung, sieben Jahre aufzubewahren"
        : null,
    })),
    counts: [
      { label: "Anfragen", count: found.submits.length },
      { label: "Angebote", count: found.offers.length },
      { label: "Rechnungen", count: found.invoices.length },
      { label: "Zahlungen", count: found.payments.length },
      { label: "Unterschriebenes", count: found.signed.length },
      { label: "Termine", count: found.bookings.length },
      { label: "Nachrichten von der Person", count: found.messages.length },
    ].filter(({ count }) => count > 0),
    hasAccount: found.hasAccount,
  };
}

const section = (title: string, body: Html | false) =>
  body && markup`<h2>${title}</h2>${body}`;

/** „Auskunft“ as a letter with everything that is kept about the person. */
export async function privacyPdf(
  { _id, contact, createdAt }: StoredContact,
  origin: string
): Promise<Buffer> {
  const found = await collect(_id, contact);
  const facts: (readonly [string, string])[] = [
    ["Art", CONTACT_KINDS[contact.kind]],
    ["Name", personName(contact)],
    ["Firma", contact.companyName],
    ["E-Mail", contact.emails.join("\n")],
    ["Telefon", contact.phones.join("\n")],
    [
      "Adresse",
      contact.addresses
        .map(({ label, text }) => [label, text].filter(Boolean).join(":\n"))
        .join("\n\n"),
    ],
    [
      "Ansprechpersonen",
      contact.people
        .map((person) =>
          [person.name, person.role, person.email, person.phone]
            .filter(Boolean)
            .join(", ")
        )
        .join("\n"),
    ],
    ["Markierungen", contact.tags.join(", ")],
    ["Notiz", contact.note],
    ...found.own,
    ["Gespeichert seit", dayOf(createdAt)],
  ];
  const rows = facts.filter(([, value]) => value);
  const pair = (label: string, value: string) =>
    [label, textLines(value)] as const;
  return companyPdf({
    origin,
    title: "Auskunft über gespeicherte Daten",
    recipient: [
      contactName(contact),
      ...(contact.addresses[0]?.text.split("\n") ?? []),
    ],
    facts: [["Datum", formatDay(todayInVienna())]],
    body: markup`
<p>Diese Angaben haben wir zu Ihnen gespeichert. Wir brauchen sie, um Ihre Anfragen zu bearbeiten und Verträge zu erfüllen. Angebote und Rechnungen bewahren wir so lange auf, wie es das Gesetz verlangt.</p>
${section(
  "Ihre Daten",
  table({
    columns: [{ label: "Angabe", width: "45mm" }, { label: "Inhalt" }],
    rows: rows.map(([label, value]) => pair(label, value)),
  })
)}
${section(
  "Ihre Anfragen",
  found.submits.length > 0 &&
    table({
      columns: [{ label: "Eingelangt", width: "28mm" }, { label: "Anfrage" }],
      rows: found.submits.map((submit) => [
        dayOf(submit.createdAt),
        textLines(
          [submitHeading(submit), answersText(submit.data)]
            .filter(Boolean)
            .join("\n")
        ),
      ]),
    })
)}
${section(
  "Angebote",
  found.offers.length > 0 &&
    table({
      columns: [
        { label: "Nummer", width: "35mm" },
        { label: "Angebot" },
        { label: "Summe", align: "right", width: "35mm" },
      ],
      rows: found.offers.map((offer) => [
        offer.number ?? "",
        offer.content.title,
        formatCents(
          offerTotals(offer.content.lines, offer.content.tax).grossCents
        ),
      ]),
    })
)}
${section(
  "Rechnungen",
  found.invoices.length > 0 &&
    table({
      columns: [
        { label: "Datum", width: "28mm" },
        { label: "Rechnung" },
        { label: "Summe", align: "right", width: "35mm" },
      ],
      rows: found.invoices.map((invoice) => [
        invoice.issuedOn ? formatDay(invoice.issuedOn) : "",
        invoiceName(invoice),
        formatCents(invoiceTotals(invoice.content).due.grossCents),
      ]),
    })
)}
${section(
  "Zahlungen",
  found.payments.length > 0 &&
    table({
      columns: [
        { label: "Datum", width: "28mm" },
        { label: "Angabe" },
        { label: "Betrag", align: "right", width: "35mm" },
      ],
      rows: found.payments.map(({ day, note, cents }) => [
        formatDay(day),
        note ?? "",
        formatCents(cents),
      ]),
    })
)}
${section(
  "Unterschriebenes",
  found.signed.length > 0 &&
    table({
      columns: [
        { label: "Datum", width: "28mm" },
        { label: "Unterlage" },
        { label: "Unterschrieben von" },
      ],
      rows: found.signed.map(({ signedAt, content, signatures }) => [
        dayOf(signedAt),
        content.title,
        signatures.map(({ name }) => name).join(", "),
      ]),
    })
)}
${section(
  "Termine",
  found.bookings.length > 0 &&
    table({
      columns: [{ label: "Von" }, { label: "Bis" }],
      rows: found.bookings.map(({ startDate, endDate }) => [
        formatDay(startDate),
        formatDay(endDate),
      ]),
    })
)}
${section(
  "Ihre Nachrichten",
  found.messages.length > 0 &&
    table({
      columns: [{ label: "Datum", width: "28mm" }, { label: "Nachricht" }],
      rows: found.messages.map(({ createdAt: at, message }) => [
        dayOf(at),
        textLines(message ?? ""),
      ]),
    })
)}
<p>Sie können Ihre Daten berichtigen oder löschen lassen, der Verarbeitung widersprechen oder sich bei der Datenschutzbehörde beschweren.</p>`,
  });
}

export interface ErasedContact {
  deleted: number;
  /** Projects that stay, with the reason. */
  kept: { title: string; reason: string }[];
}

/**
 * Deletes a contact, and with `withProjects` its Anfragen with everything in
 * them. What the law wants to be kept stays where it is.
 */
export async function forgetContact(
  stored: StoredContact,
  { withProjects }: { withProjects: boolean }
): Promise<ErasedContact> {
  const result: ErasedContact = { deleted: 0, kept: [] };
  const submits = await Submit.find(
    { contactId: stored._id },
    "title data manual createdAt"
  ).lean<StoredSubmit[]>();
  for (const submit of submits) {
    if (!withProjects) {
      result.kept.push({
        title: submitHeading(submit),
        reason: "Sie haben gewählt, dass die Anfragen bleiben.",
      });
      continue;
    }
    try {
      const { deletedSubmit } = await deleteSubmitWithBookings(
        String(submit._id)
      );
      result.deleted += deletedSubmit;
    } catch (error) {
      if (!(error instanceof DeletionRefused)) throw error;
      result.kept.push({
        title: submitHeading(submit),
        reason: error.message,
      });
    }
  }
  // Last, so that a mistake before it can be repeated.
  const ids = await eraseContact(stored._id);
  await deleteValues("contact", ids);
  return result;
}
