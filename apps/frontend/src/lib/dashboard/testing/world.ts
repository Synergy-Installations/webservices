/**
 * A small company in memory for tests of the assistant: real models, real
 * routes and real rights. Only the login, the network and the database itself
 * are replaced. All names, addresses and amounts are made up.
 *
 * A test file mocks what cannot be mocked from here:
 *
 *   vi.mock("@clerk/nextjs/server", async () =>
 *     (await import("../testing/login")).clerk);
 *   vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
 *     default: async () => {}, dbConnect: async () => {} }));
 */
import mongoose from "mongoose";
import { NextRequest } from "next/server";
// Loaded late by the routes, so they have to be known before the first test.
import "@com.synergy/frontend-backend-dashboard/models/aiUsage";
import "@com.synergy/frontend-backend-dashboard/models/rateLimitCounter";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import AuditLog from "@com.synergy/frontend-backend-dashboard/auditLog";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import BillOfMaterials from "@com.synergy/frontend-backend-dashboard/models/billOfMaterials";
import Equipment from "@com.synergy/frontend-backend-dashboard/models/equipment";
import ExtraService from "@com.synergy/frontend-backend-dashboard/models/extraService";
import FeatureSettings from "@com.synergy/frontend-backend-dashboard/models/featureSettings";
import Offer from "@com.synergy/frontend-backend-dashboard/models/offer";
import ProjectRequest from "@com.synergy/frontend-backend-dashboard/models/projectRequest";
import WorkDocument from "@com.synergy/frontend-backend-dashboard/models/workDocument";
import WorkTime from "@com.synergy/frontend-backend-dashboard/models/workTime";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import TeamDayOccupancy from "@com.synergy/frontend-backend-dashboard/teamDayOccupancy";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import {
  FEATURE_KEYS,
  type FeatureKey,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  clearFeatureCache,
  loadFeatures,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  addDays,
  todayKey,
} from "@com.synergy/frontend-backend-dashboard/montageDates";
import {
  type MemoryDb,
  useMemoryDb as replaceDatabase,
} from "../../../../../../packages/frontend/backend/dashboard/src/calendar/__tests__/memoryDb";
import { login } from "./login";

const id = (first: string) => first.padEnd(24, "0");

export const IDS = {
  /** The project everything is about, and one of somebody else. */
  submit: id("a1"),
  foreign: id("a2"),
  steps: { done: id("b1"), current: id("b2"), hidden: id("b3") },
  tasks: { open: "t-open", photo: "t-photo" },
  chat: id("c1"),
  hiddenChat: id("c2"),
  foreignChat: id("c3"),
  folder: id("d1"),
  hiddenFolder: id("d2"),
  teams: { own: id("e1"), other: id("e2") },
  offer: id("f1"),
  offerDraft: id("f2"),
  paper: id("f3"),
  paperDraft: id("f4"),
  booking: id("f5"),
  foreignBooking: id("f6"),
  requests: { customer: id("aa1"), crew: id("aa2") },
  equipment: id("f7"),
} as const;

/** One for each side, a second one of the office, and somebody unknown. */
export const PEOPLE = {
  office: { dbUserId: id("11"), name: "Olga Büro", rights: ["all:*"] },
  /** Reads every Anfrage, but may see no prices and change nothing. */
  reader: { dbUserId: id("12"), name: "Lea Leser", rights: ["all:submits"] },
  crew: { dbUserId: id("13"), name: "Max Monteur", rights: [] },
  customer: { dbUserId: id("14"), name: "Karin Kunde", rights: [] },
  partner: { dbUserId: id("15"), name: "Paul Partner", rights: [] },
  stranger: { dbUserId: id("16"), name: "Fritz Fremd", rights: [] },
} as const;
export type Person = keyof typeof PEOPLE;

const authId = (person: Person) => `user_${person}`;
export const emailOf = (person: Person) => `${person}@example.com`;

/** Words that only stand in places the named sides may not see. */
export const SECRETS = {
  purchase: "111,00 €",
  internalNote: "Geheimnotiz",
  hiddenStep: "Verborgener Schritt",
  hiddenMessage: "Verborgene Nachricht",
  hiddenFile: "verborgen.pdf",
  foreignProject: "Fremdes Projekt",
  foreignMessage: "Fremde Nachricht",
  otherTeam: "Team Nord",
  contact: ["karin@example.com", "0664 1234567", emailOf("customer")],
} as const;

const path = (name: string, submitId: string = IDS.submit) =>
  `/user-upload/dashboard/${submitId}/synergy-upload-1a2b3c-${name}`;
export const FILES = {
  plan: path("plan.pdf"),
  hidden: path("verborgen.pdf"),
  photo: path("dach.jpg"),
  attachment: path("zusage.pdf"),
} as const;

const file = (name: string, filePath: string, type = "application/pdf") => ({
  name,
  filePath,
  size: 1_000,
  type,
  status: "done",
  createdAt: new Date("2026-12-01T09:00:00Z"),
});

const member = (person: Person, rights: string[]) => ({
  userUid: PEOPLE[person].dbUserId,
  userAuthId: authId(person),
  rights,
});

const OFFICE = { kind: "person", userId: PEOPLE.office.dbUserId } as const;
const released = (at: string) => ({
  state: "released",
  version: 1,
  writtenBy: [OFFICE],
  released: { at: new Date(at), by: OFFICE },
});
const draft = { state: "draft", version: 1, writtenBy: [OFFICE] };

const offerContent = (title: string) => ({
  title,
  kind: "detail",
  variant: "complete",
  customerType: "private",
  recipient: "Karin Kunde",
  texts: { intro: "Danke für die Anfrage." },
  validUntil: addDays(todayKey(), 20),
  tax: { rate: 20 },
  internalNote: SECRETS.internalNote,
  lines: [
    {
      id: "1",
      group: "material",
      description: "Speicher",
      type: "Muster 10",
      quantity: 2,
      unit: "piece",
      purchaseCents: 11_100,
      markupPercent: null,
      unitCents: 20_000,
      price: { source: "von Hand", assumed: false, asOf: todayKey() },
    },
  ],
});

let db: MemoryDb | null = null;

/** Switches everything on, or everything but these. */
export async function switchFeatures(off: readonly FeatureKey[] = []) {
  await FeatureSettings.updateOne(
    { _id: "features" },
    {
      $set: {
        features: Object.fromEntries(
          FEATURE_KEYS.map((key) => [key, { on: !off.includes(key) }])
        ),
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );
  clearFeatureCache();
  // Read once now: many routes at the same moment would each try.
  await loadFeatures();
}

/** Empties the database and fills it anew. Call it before each test. */
export async function newWorld(): Promise<MemoryDb> {
  db ??= replaceDatabase(Object.values(mongoose.models));
  db.clear();
  await switchFeatures();

  const day = (offset: number) => addDays(todayKey(), offset);
  await Promise.all(
    (Object.keys(PEOPLE) as Person[]).map((person) => {
      const [firstName, lastName] = PEOPLE[person].name.split(" ");
      return User.create({
        _id: PEOPLE[person].dbUserId,
        status: "complete",
        firstName,
        lastName,
        emailAddress: emailOf(person),
        createdUserAuthId: authId(person),
        accessRights: PEOPLE[person].rights,
        accessRightsSyncedAt: new Date(),
        montageTeamId: person === "crew" ? IDS.teams.own : null,
      });
    })
  );
  await Team.create({
    _id: IDS.teams.own,
    name: "Team Süd",
    capabilities: ["komponenten:speicher"],
  });
  await Team.create({ _id: IDS.teams.other, name: SECRETS.otherTeam });
  await Equipment.create({ _id: IDS.equipment, name: "Kran", color: "#999" });

  await Submit.create({
    _id: IDS.submit,
    title: "PV-Anlage",
    data: {},
    emailAddress: emailOf("customer"),
    manual: {
      firstName: "Karin",
      lastName: "Kunde",
      phone: "0664 1234567",
      address: "Musterweg 1, 1010 Wien",
      services: ["Speicher"],
      note: SECRETS.internalNote,
      source: "phone",
    },
    source: "manual",
    currentStepId: IDS.steps.current,
    createdAt: new Date("2026-12-01T08:00:00Z"),
    members: [member("crew", ["read", "write"]), member("partner", ["read"])],
  });
  await Submit.create({
    _id: IDS.foreign,
    title: SECRETS.foreignProject,
    data: {},
    emailAddress: "niemand@example.com",
    manual: { lastName: "Huber", source: "email" },
    source: "manual",
    createdAt: new Date("2026-12-02T08:00:00Z"),
  });

  const shared = [
    member("crew", ["read", "messages", "documents", "edit"]),
    member("partner", ["read", "messages", "documents", "edit"]),
  ];
  await Step.create({
    _id: IDS.steps.done,
    submitId: IDS.submit,
    title: "Besichtigung",
    order: 1,
    visibility: "public",
  });
  await Step.create({
    _id: IDS.steps.current,
    submitId: IDS.submit,
    title: "Montage vorbereiten",
    order: 2,
    visibility: "public",
    members: shared,
    description: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Gerüst bestellen." }],
        },
      ],
    },
    assets: [file("plan.pdf", FILES.plan)],
    dueDate: day(3),
    assigneeId: PEOPLE.crew.dbUserId,
    tasks: [
      { id: IDS.tasks.open, title: "Gerüst bestellen", order: 1 },
      {
        id: IDS.tasks.photo,
        title: "Dach fotografieren",
        order: 2,
        needsPhoto: true,
      },
    ],
  });
  await Step.create({
    _id: IDS.steps.hidden,
    submitId: IDS.submit,
    title: SECRETS.hiddenStep,
    order: 3,
    visibility: "private",
  });

  await Chat.create({
    _id: IDS.chat,
    submitId: IDS.submit,
    title: "Mit dem Kunden",
    visibility: "public",
    members: shared,
    // Read as "no step" by the list of conversations.
    stepId: null,
  });
  await Chat.create({
    _id: IDS.hiddenChat,
    submitId: IDS.submit,
    title: "Nur Büro",
    visibility: "private",
    stepId: null,
  });
  await Chat.create({
    _id: IDS.foreignChat,
    submitId: IDS.foreign,
    title: "Allgemein",
    visibility: "public",
    stepId: null,
  });
  const write = (
    chatId: string,
    by: Person,
    message: string,
    submitId: string = IDS.submit,
    more: object = {}
  ) =>
    Message.create({
      submitId,
      chatId,
      sentByUserId: PEOPLE[by].dbUserId,
      message,
      createdAt: new Date(Date.now() - 60_000),
      ...more,
    });
  await write(IDS.chat, "customer", "Bitte erst ab 9 Uhr kommen.", undefined, {
    assets: [file("zusage.pdf", FILES.attachment)],
  });
  await write(IDS.hiddenChat, "reader", SECRETS.hiddenMessage);
  await write(IDS.foreignChat, "reader", SECRETS.foreignMessage, IDS.foreign);

  await Vault.create({
    _id: IDS.folder,
    submitId: IDS.submit,
    title: "Fotos",
    visibility: "public",
    members: shared,
  });
  await Vault.create({
    _id: IDS.hiddenFolder,
    submitId: IDS.submit,
    title: "Intern",
    visibility: "private",
  });
  const store = (vaultId: string, asset: object) =>
    Asset.create({
      submitId: IDS.submit,
      vaultId,
      asset,
      createdByUserId: PEOPLE.office.dbUserId,
    });
  await store(IDS.folder, file("dach.jpg", FILES.photo, "image/jpeg"));
  await store(IDS.hiddenFolder, file(SECRETS.hiddenFile, FILES.hidden));

  await Offer.create({
    _id: IDS.offer,
    submitId: IDS.submit,
    seriesId: IDS.offer,
    number: "2027-001",
    release: {
      ...released("2026-12-10T08:00:00Z"),
      state: "sent",
      sent: {
        at: new Date("2026-12-10T09:00:00Z"),
        by: OFFICE,
      },
    },
    content: offerContent("Angebot Speicher"),
  });
  await Offer.create({
    _id: IDS.offerDraft,
    submitId: IDS.submit,
    seriesId: IDS.offerDraft,
    release: draft,
    content: offerContent("Entwurf Wallbox"),
  });
  await BillOfMaterials.create({
    submitId: IDS.submit,
    lines: [
      {
        name: "Kabel 4 mm²",
        quantity: 50,
        unit: "metre",
        state: "ordered",
        source: "von Hand",
        assumed: false,
        asOf: todayKey(),
      },
    ],
  });
  const asked = {
    submitId: IDS.submit,
    kind: "photo",
    origin: "office",
    createdByUserId: PEOPLE.office.dbUserId,
    askedOn: todayKey(),
  };
  await ProjectRequest.create({
    ...asked,
    _id: IDS.requests.customer,
    title: "Foto vom Zählerkasten",
    to: "customer",
  });
  await ProjectRequest.create({
    ...asked,
    _id: IDS.requests.crew,
    title: "Foto vom Gerüst",
    to: "crew",
  });
  await WorkTime.create({
    submitId: IDS.submit,
    day: "2026-12-14",
    persons: 2,
    names: "Max, Ben",
    from: "07:30",
    to: "12:00",
    breakMinutes: 30,
    createdBy: PEOPLE.crew.dbUserId,
  });
  await ExtraService.create({
    submitId: IDS.submit,
    day: "2026-12-14",
    what: "Zusätzliche Steckdose",
    persons: 1,
    hours: 1.5,
    createdBy: PEOPLE.crew.dbUserId,
  });
  await WorkDocument.create({
    _id: IDS.paper,
    submitId: IDS.submit,
    kind: "workInstruction",
    values: {},
    release: released("2026-12-11T08:00:00Z"),
  });
  await WorkDocument.create({
    _id: IDS.paperDraft,
    submitId: IDS.submit,
    kind: "siteInfo",
    values: {},
    questions: ["Wie hoch ist das Dach?"],
    release: draft,
  });

  const booking = (
    bookingId: string,
    submitId: string,
    teamId: string,
    customerName: string,
    start: number
  ) =>
    Booking.create({
      _id: bookingId,
      inquiryId: submitId,
      activeInquiryId: submitId,
      teamIds: [teamId],
      startDate: day(start),
      endDate: day(start + 1),
      workingDays: [day(start), day(start + 1)],
      durationDays: 2,
      teamCount: 1,
      leadTimeWeeks: 2,
      status: "confirmed",
      customerName,
      email: "karin@example.com",
      phone: "0664 1234567",
      address: "Musterweg 1, 1010 Wien",
      kWp: 10,
    });
  await booking(IDS.booking, IDS.submit, IDS.teams.own, "Karin Kunde", 10);
  await booking(
    IDS.foreignBooking,
    IDS.foreign,
    IDS.teams.other,
    SECRETS.foreignProject,
    12
  );
  await TeamDayOccupancy.create({
    teamId: IDS.teams.other,
    dateKey: day(11),
    type: "block",
    reason: "Urlaub",
  });
  await AuditLog.create({
    actor: {
      userId: authId("office"),
      dbUserId: PEOPLE.office.dbUserId,
    },
    entityType: "submit",
    entityId: IDS.submit,
    submitId: IDS.submit,
    action: "update",
    changes: [
      {
        field: "currentStepId",
        before: IDS.steps.done,
        after: IDS.steps.current,
      },
    ],
  });
  return db;
}

/** The Anfrage without its appointment, so that a new one can be made. */
export async function withoutBooking(): Promise<void> {
  await Booking.deleteMany({ inquiryId: IDS.submit });
}

/** A request with the login of this person; null: nobody is logged in. */
export function requestOf(
  person: Person | null,
  address: string,
  init: { method?: string; body?: unknown; headers?: HeadersInit } = {}
): NextRequest {
  const headers = new Headers(init.headers);
  if (person) headers.set(login.header, authId(person));
  if (init.body !== undefined) headers.set("content-type", "application/json");
  return new NextRequest(new URL(address, "https://example.com"), {
    method: init.method ?? "GET",
    headers,
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
}
