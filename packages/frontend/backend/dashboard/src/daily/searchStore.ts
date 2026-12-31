/**
 * Finds what somebody searches for. Server only.
 *
 * The index only says where to look. Whether the person may see it is asked
 * of the real documents each time, with the same rules as their pages, and
 * their titles come from there.
 */
import {
  type AccessContext,
  canReadAllSubmitContent,
  canSeeContacts,
  canSeePrices,
  canSeeStepTasks,
  isOfficeStaff,
  isSubmitOwner,
  type MemberAccessShape,
  readableContentFilter,
  type SubmitContentKind,
} from "../auth/access";
import { Types } from "mongoose";
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import { invoiceName } from "../closing/invoice";
import AssetModel from "../db/models/asset";
import ChatModel from "../db/models/chat";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import MessageModel from "../db/models/message";
import OfferModel, { type OfferInterface } from "../db/models/offer";
import SearchEntryModel, {
  type SearchEntryInterface,
} from "../db/models/searchEntry";
import StepModel from "../db/models/step";
import SubmitModel from "../db/models/submit";
import VaultModel from "../db/models/vault";
import { dbConnect } from "../db/utils/mongodb";
import { offerName } from "../offers/offer";
import type { FeatureKey } from "../platform/features";
import { isFeatureOn } from "../platform/featureStore";
import {
  queryWords,
  textMatches,
  wordFilter,
  wordsOf,
} from "../platform/searchText";
import { listContacts } from "./contactStore";
import { TASK_STATES } from "./tasks";
import { findTasks } from "./taskStore";
import {
  entryFilter,
  type IndexedKind,
  rankEntries,
  SEARCH_LIMITS,
  type SearchHit,
  type SearchKind,
  snippet,
} from "./search";
import { say } from "../language/serverLanguage";

const toObjectId = (id: string) => new Types.ObjectId(id);
const iso = (at: unknown): string =>
  at ? new Date(at as string).toISOString() : "";

interface Person {
  ctx: AccessContext;
  /** Mongo filter for the Anfragen the person may read; {}: all. */
  readable: Record<string, unknown>;
  /** Verified addresses only. */
  getEmailAddresses: () => Promise<string[]>;
}

/** One search of one person. */
class Search {
  constructor(
    private person: Person,
    private query: string,
    private isForgiving: boolean,
    /** Null: every Anfrage of the company. */
    private readableIds: unknown[] | null,
    private max: number
  ) {}

  /** Entries of the index, the best first. */
  private async entries(
    kinds: readonly IndexedKind[]
  ): Promise<SearchEntryInterface[]> {
    const filter = entryFilter(this.query, this.isForgiving);
    if (!filter) return [];
    const found = await SearchEntryModel.find({
      kind: kinds.length === 1 ? kinds[0] : { $in: [...kinds] },
      ...(this.readableIds ? { submitId: { $in: this.readableIds } } : {}),
      ...filter,
    })
      .limit(SEARCH_LIMITS.candidates)
      .maxTimeMS(5_000)
      .lean<SearchEntryInterface[]>();
    return rankEntries(this.query, found);
  }

  /** Of a step, conversation or folder: what this person may read. */
  private readableParts(kind: SubmitContentKind): Record<string, unknown> {
    const { ctx } = this.person;
    return canReadAllSubmitContent(ctx, kind)
      ? {}
      : readableContentFilter(ctx, toObjectId);
  }

  /** „Titel – Name“ of these Anfragen, as far as they may be read. */
  private async headings(
    ids: readonly unknown[]
  ): Promise<
    Map<string, { title: string; at: string; emailAddress?: string }>
  > {
    if (!ids.length) return new Map();
    const submits = await SubmitModel.find(
      { $and: [{ _id: { $in: ids } }, this.person.readable] },
      `${SUBMIT_HEADING_FIELDS} createdAt emailAddress`
    ).lean<any[]>();
    return new Map(
      submits.map((submit) => [
        String(submit._id),
        {
          title: submitHeading(submit),
          at: iso(submit.createdAt),
          emailAddress: submit.emailAddress,
        },
      ])
    );
  }

  async projects(): Promise<SearchHit[]> {
    const entries = (await this.entries(["project"])).slice(0, this.max);
    const headings = await this.headings(entries.map((e) => e.submitId));
    return entries.flatMap(({ submitId }) => {
      const id = String(submitId);
      const heading = headings.get(id);
      return heading
        ? {
            kind: "project" as const,
            id,
            title: heading.title,
            detail: "",
            path: `/dashboard/submits/${id}`,
            at: heading.at,
          }
        : [];
    });
  }

  async contacts(): Promise<SearchHit[]> {
    if (!canSeeContacts(this.person.ctx)) return [];
    const { contacts } = await listContacts({
      query: this.query,
      tag: "",
      after: null,
    });
    return contacts
      .slice(0, this.max)
      .map(({ _id, name, second, email, phone }) => ({
        kind: "contact",
        id: _id,
        title: name,
        detail: [second, email, phone].filter(Boolean).join(" · "),
        path: `/dashboard/kontakte/${_id}`,
        at: "",
      }));
  }

  async steps(): Promise<SearchHit[]> {
    const { ctx, getEmailAddresses } = this.person;
    const entries = await this.entries(["step", "stepTasks"]);
    const steps = await StepModel.find(
      {
        _id: { $in: entries.map(({ refId }) => refId) },
        ...this.readableParts("steps"),
      },
      "title submitId members tasks createdAt"
    ).lean<
      {
        _id: unknown;
        title?: string;
        submitId: unknown;
        members?: MemberAccessShape[];
        tasks?: { title: string }[];
        createdAt?: Date;
      }[]
    >();
    const byId = new Map(steps.map((step) => [String(step._id), step]));
    const headings = await this.headings(steps.map((step) => step.submitId));
    const hits = new Map<string, SearchHit>();
    for (const { kind, refId } of entries) {
      const id = String(refId);
      const step = byId.get(id);
      const heading = step && headings.get(String(step.submitId));
      if (!heading || hits.has(id)) continue;
      const words = queryWords(this.query);
      const task =
        kind === "stepTasks" &&
        step.tasks?.find(({ title }) =>
          words.some((word) => textMatches(word, [title]))
        );
      if (kind === "stepTasks") {
        const isCustomer =
          !isOfficeStaff(ctx) &&
          (await isSubmitOwner(heading, getEmailAddresses));
        if (!task || !canSeeStepTasks(ctx, step, isCustomer)) continue;
      }
      hits.set(id, {
        kind: "step",
        id,
        title: step.title?.trim() || say("Schritt ohne Titel"),
        detail: [heading.title, task && task.title].filter(Boolean).join(" · "),
        path: `/dashboard/submits/${step.submitId}/steps/${id}/general`,
        at: iso(step.createdAt),
      });
      if (hits.size >= this.max) break;
    }
    return Array.from(hits.values());
  }

  async messages(): Promise<SearchHit[]> {
    const entries = await this.entries(["chat", "stepChat"]);
    const idsOf = (kind: IndexedKind) =>
      entries.filter((entry) => entry.kind === kind).map(({ refId }) => refId);
    const readable = this.readableParts("messages");
    const [chats, steps] = await Promise.all([
      ChatModel.find(
        { _id: { $in: idsOf("chat") }, ...readable },
        "title"
      ).lean<{ _id: unknown; title?: string }[]>(),
      StepModel.find(
        { _id: { $in: idsOf("stepChat") }, ...readable },
        "title"
      ).lean<{ _id: unknown; title?: string }[]>(),
    ]);
    const places = new Map(
      [...chats, ...steps].map(({ _id, title }) => [
        String(_id),
        title?.trim() ?? "",
      ])
    );
    // Only the best places: their messages are read one after the other.
    const best = entries
      .filter(({ refId }) => places.has(String(refId)))
      .slice(0, this.max);
    const headings = await this.headings(best.map((entry) => entry.submitId));
    const hits = await Promise.all(
      best.map(async (entry): Promise<SearchHit | null> => {
        const id = String(entry.refId);
        const heading = headings.get(String(entry.submitId));
        if (!heading) return null;
        const isStep = entry.kind === "stepChat";
        const base = `/dashboard/submits/${entry.submitId}`;
        const hit = {
          kind: "message" as const,
          id,
          title: [places.get(id), heading.title].filter(Boolean).join(" · "),
          path: isStep
            ? `${base}/steps/${id}/chat`
            : `${base}/chats/${id}/messages`,
        };
        const message = await this.messageIn(entry, places.get(id) ?? "");
        if (message) return { ...hit, ...message };
        // The name of the conversation itself.
        return !isStep && textMatches(this.query, [places.get(id)])
          ? { ...hit, detail: "", at: iso(entry.at) }
          : null;
      })
    );
    return hits.flatMap((hit) => hit ?? []);
  }

  /** The newest message there that has the words. */
  private async messageIn(
    entry: SearchEntryInterface,
    placeTitle: string
  ): Promise<Pick<SearchHit, "detail" | "at"> | null> {
    const known = [...entry.around, ...wordsOf([placeTitle])];
    const words = queryWords(this.query);
    // Words of the project or the conversation need not be in the message.
    const missing = words.filter(
      (word) => !known.some((other) => other.startsWith(word))
    );
    const wanted = (missing.length ? missing : words).join(" ");
    const messages = await MessageModel.find(
      {
        submitId: entry.submitId,
        deletedAt: null,
        ...(entry.kind === "stepChat"
          ? { stepId: entry.refId }
          : { chatId: entry.refId }),
      },
      "message assets createdAt"
    )
      .sort({ createdAt: -1 })
      .limit(500)
      .lean<
        { message?: string; assets?: { name?: string }[]; createdAt: Date }[]
      >();
    const found = messages.find(({ message, assets }) =>
      textMatches(wanted, [message, ...(assets ?? []).map(({ name }) => name)])
    );
    if (!found) return null;
    const file = found.assets?.find(({ name }) => textMatches(wanted, [name]));
    return {
      detail: snippet(
        wanted,
        textMatches(wanted, [found.message])
          ? (found.message ?? "")
          : (file?.name ?? found.message ?? "")
      ),
      at: iso(found.createdAt),
    };
  }

  async files(): Promise<SearchHit[]> {
    const entries = await this.entries(["file"]);
    const assets = await AssetModel.find(
      { _id: { $in: entries.map(({ refId }) => refId) } },
      "asset vaultId submitId"
    ).lean<any[]>();
    const vaults = await VaultModel.find(
      {
        _id: { $in: assets.map(({ vaultId }) => vaultId) },
        ...this.readableParts("assets"),
      },
      "title"
    ).lean<{ _id: unknown; title?: string }[]>();
    const byId = new Map(assets.map((entry) => [String(entry._id), entry]));
    const folders = new Map(
      vaults.map(({ _id, title }) => [String(_id), title?.trim() ?? ""])
    );
    const open = entries
      .flatMap(({ refId }) => byId.get(String(refId)) ?? [])
      .filter(({ vaultId }) => folders.has(String(vaultId)))
      .slice(0, this.max);
    const headings = await this.headings(open.map((entry) => entry.submitId));
    return open.flatMap((entry) => {
      const heading = headings.get(String(entry.submitId));
      if (!heading) return [];
      return {
        kind: "file" as const,
        id: String(entry._id),
        title: entry.asset?.name ?? say("Datei"),
        detail: [folders.get(String(entry.vaultId)), heading.title]
          .filter(Boolean)
          .join(" · "),
        path: `/dashboard/submits/${entry.submitId}/vaults/${entry.vaultId}/assets`,
        at: iso(entry.asset?.createdAt),
      };
    });
  }

  async tasks(): Promise<SearchHit[]> {
    const { ctx, readable, getEmailAddresses } = this.person;
    const words = wordFilter(this.query, { forgiving: this.isForgiving });
    if (!words) return [];
    const rows = await findTasks({ ctx, readable, getEmailAddresses }, words);
    return rows.slice(0, this.max).map((row) => ({
      kind: "task",
      id: row.id,
      title: row.title,
      detail: [
        row.projectName,
        row.assigneeName,
        row.state === "done" && say(TASK_STATES.done),
      ]
        .filter(Boolean)
        .join(" · "),
      path: `/dashboard/aufgaben?aufgabe=${row.id}`,
      at: "",
    }));
  }

  /** Offers and invoices: only for who sees prices. */
  private async priced<T extends { _id: unknown; submitId: unknown }>(
    kind: "offer" | "invoice",
    read: (ids: unknown[]) => Promise<T[]>,
    show: (doc: T) => { title: string; page: string; at: unknown }
  ): Promise<SearchHit[]> {
    if (!canSeePrices(this.person.ctx)) return [];
    const entries = (await this.entries([kind])).slice(0, this.max);
    const docs = await read(entries.map(({ refId }) => refId));
    const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
    const headings = await this.headings(docs.map((doc) => doc.submitId));
    return entries.flatMap(({ refId }) => {
      const doc = byId.get(String(refId));
      const heading = doc && headings.get(String(doc.submitId));
      if (!heading) return [];
      const { title, page, at } = show(doc);
      return {
        kind,
        id: String(refId),
        title,
        detail: heading.title,
        path: `/dashboard/submits/${doc.submitId}/${page}`,
        at: iso(at),
      };
    });
  }

  offers = () =>
    this.priced(
      "offer",
      (ids) =>
        OfferModel.find({ _id: { $in: ids } }).lean<OfferInterface[]>() as any,
      (offer: any) => ({
        title: say(offerName(offer)),
        page: "angebot",
        at: offer.updatedAt,
      })
    );

  invoices = () =>
    this.priced(
      "invoice",
      (ids) =>
        InvoiceModel.find({ _id: { $in: ids } }).lean<
          InvoiceInterface[]
        >() as any,
      (invoice: any) => ({
        title: say(invoiceName(invoice)),
        page: "abschluss",
        at: invoice.updatedAt,
      })
    );
}

const SOURCES: readonly {
  kind: SearchKind;
  feature?: FeatureKey;
  find: (search: Search) => Promise<SearchHit[]>;
}[] = [
  { kind: "project", find: (search) => search.projects() },
  {
    kind: "contact",
    feature: "contacts",
    find: (search) => search.contacts(),
  },
  { kind: "task", feature: "allTasks", find: (search) => search.tasks() },
  { kind: "step", find: (search) => search.steps() },
  { kind: "message", find: (search) => search.messages() },
  { kind: "file", find: (search) => search.files() },
  { kind: "offer", feature: "offers", find: (search) => search.offers() },
  {
    kind: "invoice",
    feature: "invoiceDrafts",
    find: (search) => search.invoices(),
  },
];

/** In the company of the frame. Without `kind` a few of each. */
export async function findEverywhere(
  person: Person,
  query: string,
  kind: SearchKind | null
): Promise<{ hits: SearchHit[]; isSimilar: boolean }> {
  await dbConnect();
  const readableIds = Object.keys(person.readable).length
    ? await SubmitModel.distinct("_id", person.readable)
    : null;
  const run = async (isForgiving: boolean) => {
    const search = new Search(
      person,
      query,
      isForgiving,
      readableIds,
      kind ? SEARCH_LIMITS.shownAlone : SEARCH_LIMITS.shown
    );
    const lists = await Promise.all(
      SOURCES.filter((source) => !kind || source.kind === kind).map(
        async ({ feature, find }) =>
          !feature || (await isFeatureOn(feature)) ? find(search) : []
      )
    );
    return lists.flat();
  };
  const hits = await run(false);
  if (hits.length) return { hits, isSimilar: false };
  // Nothing is written like that: maybe a letter is wrong.
  const similar = await run(true);
  return { hits: similar, isSimilar: similar.length > 0 };
}
