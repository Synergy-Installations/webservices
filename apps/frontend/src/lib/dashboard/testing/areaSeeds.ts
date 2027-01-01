/** Things that lie around in the company of `dailyWorld.ts`, for its areas. */
import {
  exampleInvoice,
  ISSUER,
} from "../../../../../../packages/frontend/backend/dashboard/src/closing/__tests__/exampleInvoice";
import { exampleOffer } from "../../../../../../packages/frontend/backend/dashboard/src/offers/__tests__/exampleOffer";
import { openChat } from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import { putAside } from "@com.synergy/frontend-backend-dashboard/assistant/pastChats";
import { fileKey } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/fileRef";
import { newDraft } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { readRequest } from "@com.synergy/frontend-backend-dashboard/requests/request";
import {
  HOLZ,
  id,
  oid,
  PEOPLE,
  type Person,
  PROJECT,
  STEP,
  type World,
} from "../__tests__/dailyWorld";

const dayBefore = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

export const seedsOf = (world: World) => ({
  /** A draft for null. Released ones are overdue. */
  invoice(number: string | null, more: Record<string, unknown> = {}): string {
    const { _id, createdAt, updatedAt, ...doc } = exampleInvoice("1", number);
    return world.put("Invoice", {
      ...doc,
      issuedOn: number ? dayBefore(40) : null,
      submitId: oid(PROJECT),
      content: {
        ...doc.content,
        serviceFrom: dayBefore(50),
        serviceTo: dayBefore(45),
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      ...more,
    });
  },
  /** „Firmendaten“, as an invoice needs them. */
  company: (): string => {
    const { _id: _none, ...issuer } = { _id: "", ...ISSUER };
    return world.put("CompanySettings", { _id: "company", ...issuer });
  },
  /** An earlier conversation about the project; answers its id. */
  async pastChat(person: Person): Promise<string> {
    const place = { ownerId: PEOPLE[person]._id, submitId: PROJECT };
    await world.in("synergie", async () => {
      const chat = (await openChat(place))!;
      await chat.append({
        messages: [
          {
            role: "user",
            content: [{ type: "text", text: "Wie weit ist Karl?" }],
          },
          {
            role: "assistant",
            content: [{ type: "text", text: "Fast fertig." }],
          },
        ],
      });
      await chat.close();
      await putAside(place);
    });
    return String(world.list("AssistantPastChat").at(-1)!._id);
  },
  payment: (invoiceId: string): string =>
    world.put("Payment", {
      submitId: oid(PROJECT),
      invoiceId: oid(invoiceId),
      cents: 10_000,
      day: dayBefore(3),
      source: "manual",
      note: "",
      createdAt: new Date(),
    }),
  task: (more: object = {}): string =>
    world.put("Task", {
      title: "Leiter holen",
      note: "",
      submitId: null,
      assigneeId: oid(PEOPLE.otto._id),
      dueDate: null,
      repeat: null,
      seriesId: null,
      state: "open",
      photos: [],
      createdBy: oid(PEOPLE.otto._id),
      words: ["leiter", "holen"],
      revision: 0,
      createdAt: new Date(),
      ...more,
    }),
  /** Asked of the customer, unless it says otherwise. */
  request: (more: object = {}): string =>
    world.put("ProjectRequest", {
      ...readRequest({ kind: "text", title: "Welche Farbe?" }),
      submitId: oid(PROJECT),
      state: "open",
      reason: "",
      answer: null,
      drafts: [],
      history: [],
      createdByUserId: PEOPLE.olga._id,
      createdAt: new Date(),
      askedOn: dayBefore(4),
      reminders: 0,
      remindedOn: null,
      gaveUpOn: null,
      overdueFor: null,
      revision: 0,
      ...more,
    }),
  /** Holz Muster works for the operator. */
  job: (more: object = {}): string =>
    world.put("GuestAssignment", {
      submitId: oid(PROJECT),
      kind: "job",
      guestCompanyId: HOLZ,
      emailAddress: "",
      scope: "Dachhaken setzen",
      from: "2027-02-01",
      to: "2027-02-05",
      level: "work",
      stepIds: [oid(STEP)],
      vaultIds: [],
      requirements: [],
      amountCents: 100_000,
      state: "offered",
      notes: [],
      people: [],
      keptOut: [],
      approvals: [],
      acceptedAt: null,
      endedAt: null,
      endedBy: null,
      createdBy: oid(PEOPLE.olga._id),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...more,
    }),
  accessRequest: (): string =>
    world.put("AccessRequest", {
      submitId: oid(PROJECT),
      userUid: oid(PEOPLE.petra._id),
      userAuthId: "clerk_petra",
      emailAddress: "petra@example.com",
      message: "",
      status: "pending",
      requestedAt: new Date(),
      rights: [],
      notified: 0,
    }),
  folder: (more: object = {}): string =>
    world.put("Vault", {
      submitId: oid(PROJECT),
      title: "Pläne",
      visibility: "private",
      members: [],
      createdAt: new Date(),
      ...more,
    }),
  offer(state: "draft" | "released" | "sent"): string {
    const { _id, seriesId, ...doc } = exampleOffer(state);
    return world.put("Offer", {
      ...doc,
      seriesId: oid(seriesId),
      submitId: oid(PROJECT),
      content: { ...doc.content, openQuestions: [] },
    });
  },
  /** A list with two customers, opened and not yet taken over. */
  importRun(more: Record<string, unknown> = {}): string {
    const _id = world.put("ImportRun", {
      state: "draft",
      createdBy: oid(PEOPLE.olga._id),
      files: [
        { name: "Kunden.xlsx", filePath: "", bytes: 9_000, isOpened: true },
      ],
      tables: [
        {
          id: "f0r0",
          name: "Kunden.xlsx",
          columns: ["Vorname", "Nachname", "Ort", "Kürzel"],
          rows: 2,
          samples: [["Ida"], ["Beispiel"], ["Graz"], ["IB"]],
          isOn: true,
          targets: ["contact"],
          mapping: [
            "contact.firstName",
            "contact.lastName",
            "contact.city",
            null,
          ],
          by: ["heading", "heading", "heading", null],
          options: {
            duplicates: "suggest",
            tag: "",
            partnerId: null,
            goodsGroup: "other",
            group: "main",
            unit: "piece",
            priceDay: "2026-12-01",
            teamId: null,
          },
          words: {},
        },
      ],
      readings: [
        {
          id: "f1r0",
          name: "Visitenkarte.jpg",
          file: 0,
          entry: "Visitenkarte.jpg",
          type: "image/jpeg",
          bytes: 200_000,
          pages: 1,
          state: "waiting",
          targets: [],
          found: 0,
          rounds: 0,
          problem: null,
        },
      ],
      problems: [],
      rows: null,
      counts: {},
      failed: 0,
      progress: null,
      isPlanned: false,
      undoChanged: false,
      kept: 0,
      appliedAt: null,
      undoneAt: null,
      undoneBy: null,
      keptUntil: new Date(Date.now() + 30 * 86_400_000),
      isTidied: false,
      problem: null,
      busyUntil: null,
      tries: 0,
      revision: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...more,
    });
    world.put("ImportPiece", {
      runId: oid(_id),
      table: "f0r0",
      index: 0,
      rows: [
        { n: 2, cells: ["Ida", "Beispiel", "Graz", "IB"] },
        { n: 3, cells: ["Udo", "Beispiel", "Linz", "UB"] },
      ],
      plan: null,
      order: null,
      isDone: false,
    });
    return _id;
  },
  /** A draft for the building site. */
  paper: (): string =>
    world.put("WorkDocument", {
      submitId: oid(PROJECT),
      kind: "workInstruction",
      values: {},
      photos: [],
      questions: [],
      revision: 1,
      release: newDraft({ kind: "person", userId: PEOPLE.olga._id }),
      pdf: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  /** Things from the building site, for „loeschen“. */
  materialLine(): string {
    const _id = "4".repeat(24);
    world.put("BillOfMaterials", {
      submitId: oid(PROJECT),
      lines: [
        {
          _id: oid(_id),
          articleId: null,
          name: "Kabel 4 mm²",
          quantity: 20,
          unit: "metre",
          state: "planned",
          origin: "manual",
        },
      ],
    });
    return _id;
  },
  workTime: (): string =>
    world.put("WorkTime", {
      submitId: oid(PROJECT),
      day: dayBefore(3),
      persons: 2,
      from: "08:00",
      to: "12:00",
      breakMinutes: 0,
      km: 0,
      names: "",
      note: "",
      createdBy: PEOPLE.mario._id,
      createdAt: new Date(),
    }),
  extraService: (): string =>
    world.put("ExtraService", {
      submitId: oid(PROJECT),
      day: dayBefore(3),
      what: "Zusätzliche Steckdose",
      persons: 1,
      hours: 1,
      material: "",
      km: 0,
      photos: [],
      state: "done",
      sharedAt: null,
      createdBy: PEOPLE.mario._id,
      createdAt: new Date(),
    }),
  message: (sentBy: Person): string =>
    world.put("Message", {
      submitId: oid(PROJECT),
      stepId: oid(STEP),
      sentByUserId: oid(PEOPLE[sentBy]._id),
      message: "Bitte erst ab 9 Uhr.",
      assets: [],
      deletedAt: null,
      createdAt: new Date(),
    }),
  file(vaultId: string): string {
    const filePath = `/user-upload/dashboard/${PROJECT}/plan.pdf`;
    world.put("Asset", {
      submitId: oid(PROJECT),
      vaultId: oid(vaultId),
      createdByUserId: oid(PEOPLE.olga._id),
      asset: { name: "Plan.pdf", filePath, type: "application/pdf" },
      createdAt: new Date(),
    });
    return fileKey(
      { submitId: PROJECT, kind: "vault", itemId: vaultId },
      filePath
    );
  },
  /** Somebody without an account. */
  invited(): string {
    const _id = world.put("User", {
      _id: id(9),
      firstName: "Nina",
      lastName: "Neu",
      emailAddress: "nina@example.com",
      accessRights: [],
      status: "invited",
      createdAt: new Date(),
    });
    world
      .get("Submit", PROJECT)!
      .members.push({ userUid: _id, rights: ["read"] });
    world.put("Invitation", {
      submitId: oid(PROJECT),
      userUid: oid(_id),
      emailAddress: "nina@example.com",
      kind: "invite",
      status: "pending",
      rights: ["read"],
      invitedBy: { userId: "clerk_olga", dbUserId: oid(PEOPLE.olga._id) },
      sends: [],
      createdAt: new Date(),
    });
    return _id;
  },
  /** From Holz, to the operator. */
  incoming(): string {
    const { content, issuer } = exampleInvoice("1", "H-7");
    return world.put("IncomingInvoice", {
      submitId: oid(PROJECT),
      assignmentId: oid(
        this.job({ state: "accepted", acceptedAt: new Date() })
      ),
      guestCompanyId: HOLZ,
      invoiceId: "2".repeat(24),
      number: "H-7",
      issuedOn: dayBefore(10),
      dueOn: dayBefore(-4),
      content,
      issuer: { ...ISSUER, ...issuer },
      state: "received",
      notes: [],
      paidOn: null,
      cancelledBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  },
  signed: (): string =>
    world.put("SignedDocument", {
      submitId: oid(PROJECT),
      kind: "acceptance",
      itemId: oid("3".repeat(24)),
      content: {
        title: "Abnahmeprotokoll",
        facts: [],
        parts: [],
        statement: "",
      },
      hash: "a".repeat(64),
      signatures: [
        { side: "customer", name: "Karl Kunde", strokes: [[1, 1, 2, 2]] },
      ],
      place: "Graz",
      signedAt: new Date(),
      createdAt: new Date(),
    }),
  /** Holz pays by invoice and may go to another plan. */
  plans(): string {
    const plan = (name: string, monthCents: number) =>
      world.put("Plan", {
        name,
        description: "",
        points: [],
        monthCents,
        yearCents: monthCents * 10,
        personMonthCents: 1_000,
        personYearCents: 10_000,
        trialDays: 0,
        limits: { ownDomain: false, singleSignOn: false },
        features: null,
        kinds: ["business"],
        visible: true,
        order: 0,
        retiredAt: null,
        prices: [],
        tenantId: undefined,
        createdAt: new Date(),
      });
    const small = plan("Klein", 10_000);
    const start = new Date(Date.now() - 10 * 86_400_000);
    world.put("Subscription", {
      tenantId: HOLZ,
      state: "active",
      payment: "invoice",
      mode: null,
      planId: small,
      planName: "Klein",
      interval: "month",
      persons: 0,
      baseCents: 10_000,
      personCents: 1_000,
      startedAt: start,
      anchor: start,
      periodStart: start,
      periodEnd: new Date(Date.now() + 20 * 86_400_000),
      cancelAtPeriodEnd: false,
      revision: 0,
      uidCheck: { state: "none", uid: "", at: null },
      mayPayByInvoice: true,
      invoiceData: {
        company: "Holz Muster",
        street: "Sägeweg 1",
        postalCode: "8010",
        city: "Graz",
        country: "AT",
        uid: "",
        emailAddress: "hanna@example.com",
      },
      createdAt: start,
    });
    return plan("Gross", 20_000);
  },
});
export type Seeds = ReturnType<typeof seedsOf>;
