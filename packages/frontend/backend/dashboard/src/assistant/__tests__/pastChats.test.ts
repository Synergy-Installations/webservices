import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import Asset from "../../db/models/asset";
import AssistantChat from "../../db/models/assistantChat";
import AssistantPastChat from "../../db/models/assistantPastChat";
import AssistantUpload from "../../db/models/assistantUpload";
import CompanySetup from "../../db/models/companySetup";
import FeatureSettings from "../../db/models/featureSettings";
import FileRemoval from "../../db/models/fileRemoval";
import HandoverFolder from "../../db/models/handoverFolder";
import ExtraService from "../../db/models/extraService";
import SignedDocument from "../../db/models/signedDocument";
import Step from "../../db/models/step";
import Submit from "../../db/models/submit";
import Vault from "../../db/models/vault";
import WorkDocument from "../../db/models/workDocument";
import { runAsCompany } from "../../platform/companyContext";
import { clearFeatureCache } from "../../platform/featureStore";
import { OPERATOR_ID } from "../../platform/tenant";
import { ASSISTANT_DELETION } from "../submitDeletion";
import { leaveAssistant } from "../dashboard/leaving";
import {
  type ChatPlace,
  decideProposal,
  openChat,
  readChat,
} from "../chatStore";
import { fileKey } from "../dashboard/fileRef";
import { assistantNote, type HistoryMessage } from "../history";
import { listForOffice, readForOffice } from "../officeReads";
import {
  CHATS_PER_PAGE,
  deleteChat,
  listChats,
  putAside,
  readOwnChat,
  renameChat,
  resumeChat,
  talkedAbout,
} from "../pastChats";
import { proposalAction } from "../proposalRoutes";
import type { AssistantProposal } from "../proposals";

const db = useMemoryDb([
  Asset,
  AssistantChat,
  AssistantPastChat,
  AssistantUpload,
  CompanySetup,
  ExtraService,
  FeatureSettings,
  FileRemoval,
  HandoverFolder,
  SignedDocument,
  Step,
  Submit,
  Vault,
  WorkDocument,
]);
const FIRMA = "c0000000000000000000000a";
const PROJECT = "0000000000000000000000b1";
const OTHER = "0000000000000000000000b2";
const ANNA = "0000000000000000000000a1";
const EVA = "0000000000000000000000a2";
const PLACE: ChatPlace = { ownerId: ANNA, submitId: PROJECT };
const here = <T>(work: () => Promise<T>) => runAsCompany(OPERATOR_ID, work);
const there = <T>(work: () => Promise<T>) => runAsCompany(FIRMA, work);

const question = (text: string, more: object[] = []): HistoryMessage => ({
  role: "user",
  content: [{ type: "text", text }, ...more] as never,
});
/** With everything the person does not see. */
const answer = (text: string): HistoryMessage[] => [
  {
    role: "system",
    content: [{ type: "text", text: "Geheimer Stand der Anwendung" }],
  },
  {
    role: "assistant",
    content: [
      { type: "thinking", thinking: "Denkt nach", signature: "s{}" },
      { type: "tool_use", id: "t1", name: "schritte_lesen", input: {} },
    ] as never,
  },
  {
    role: "user",
    content: [
      {
        type: "tool_result",
        tool_use_id: "t1",
        content: [{ type: "text", text: "Werkzeugdaten: Lärchenholz" }],
      },
    ],
  },
  assistantNote(text),
];
const card = (id: string, text: string): AssistantProposal => ({
  id,
  title: "Nachricht schreiben",
  lines: [{ label: "Text", value: text }],
  action: proposalAction(
    "chatMessage",
    { submitId: PROJECT, chatId: PROJECT },
    { message: text }
  ),
  state: "open",
});

async function talk(
  place: ChatPlace,
  turns: [asked: string, said: string, noticed?: boolean][],
  proposals: AssistantProposal[] = []
) {
  const chat = (await openChat(place))!;
  for (const [asked, said, noticed] of turns) {
    await chat.append({ messages: [question(asked)], noticed });
    await chat.append({ messages: answer(said) });
  }
  if (proposals.length) {
    await chat.append({
      messages: [
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: "t2",
              content: [
                {
                  type: "text",
                  text: `Der Person zur Bestätigung vorgelegt: ${proposals.map(({ id }) => id).join(", ")}. Es ist noch nichts geändert.`,
                },
              ],
            },
          ],
        },
        assistantNote("Bitte prüfen."),
      ],
      proposals,
    });
  }
  await chat.close();
}
const running = () => db.all(AssistantChat);
const past = () => db.all(AssistantPastChat);
const mine = (
  more: Partial<Parameters<typeof listChats>[0]> = {},
  ownerId = ANNA
) => listChats({ ownerId, submitIds: [PROJECT, OTHER], here: null, ...more });
const switchOn = (...keys: string[]) => {
  db.of("FeatureSettings").set("features", {
    _id: "features",
    features: Object.fromEntries(
      ["dashboardAssistant", ...keys].map((key) => [key, { on: true }])
    ),
  });
  return here(async () => clearFeatureCache());
};

beforeEach(async () => {
  db.clear();
  await switchOn();
  await here(async () => {
    await Submit.create({ _id: PROJECT, data: {} });
    await Submit.create({ _id: OTHER, data: {} });
  });
});

describe("„Neues Gespräch“", () => {
  it("puts the old one aside, letter for letter", async () => {
    await here(async () => {
      await talk(PLACE, [["Wo ist das Kabel?", "Im Lager."]]);
      const [before] = running();
      await putAside(PLACE);
      expect(running()).toEqual([]);
      expect(past()).toHaveLength(1);
      const [after] = past();
      expect(after.messages).toEqual(before.messages);
      expect(String(after._id)).toBe(String(before._id));
      expect(after.lastAt).toEqual(before.lastAt);
      expect(after.expiresAt).toBeNull();
      expect(await readChat(PLACE)).toMatchObject({ messages: [] });
      // Once more, for a second click.
      await putAside(PLACE);
      expect(past()).toHaveLength(1);
    });
  });

  it("leaves nothing behind for a conversation without a question", async () => {
    await here(async () => {
      await (await openChat(PLACE))!.close();
      await putAside(PLACE);
      expect(running()).toEqual([]);
      expect(past()).toEqual([]);
    });
  });

  it("takes it away from an answer that is being written", async () => {
    await here(async () => {
      const chat = (await openChat(PLACE))!;
      await chat.append({ messages: [question("Eins")] });
      await putAside(PLACE);
      await expect(
        chat.append({ messages: [assistantNote("Zu spät")] })
      ).rejects.toThrow("CHAT_LOST");
      expect(await chat.isStopped()).toBe(true);
      expect(past()[0].messages).toHaveLength(1);
    });
  });

  it("closes the cards for good, and says so to Claude", async () => {
    await here(async () => {
      await talk(
        PLACE,
        [["Schreib Eva", "Gern."]],
        [card("v1", "Hallo"), { ...card("v2", "Servus"), state: "done" }]
      );
      await putAside(PLACE);
      const [{ _id }] = past();
      const states = (messages: any[]) =>
        messages
          .flatMap(({ parts }) => parts)
          .filter(({ type }) => type === "proposal")
          .map(({ proposal }) => `${proposal.id} ${proposal.state}`);
      expect(states((await readOwnChat(ANNA, String(_id)))!.messages)).toEqual([
        "v1 old",
        "v2 done",
      ]);
      expect(
        await decideProposal(PLACE, { id: "v1", to: "running" })
      ).toHaveProperty("problem");

      await resumeChat(ANNA, String(_id));
      expect(await decideProposal(PLACE, { id: "v1", to: "running" })).toEqual({
        problem: "Das ist schon entschieden.",
      });
      const chat = (await openChat(PLACE))!;
      expect(chat.news.map(({ id, state }) => `${id} ${state}`)).toContain(
        "v1 old"
      );
    });
  });
});

describe("„Weiterführen“", () => {
  it("swaps it with the running one", async () => {
    await here(async () => {
      await talk(PLACE, [["Erstes", "Ja."]]);
      const [first] = running();
      await putAside(PLACE);
      await talk(PLACE, [["Zweites", "Auch."]]);
      expect(await resumeChat(ANNA, String(first._id))).toEqual(PLACE);
      expect(running().map(({ title }) => title)).toEqual(["Erstes"]);
      expect(past().map(({ title }) => title)).toEqual(["Zweites"]);
      expect(running()[0].messages).toEqual(first.messages);
      expect(running()[0].run).toBeNull();
      await talk(PLACE, [["Drittes", "Gut."]]);
      expect(running()[0].messages.slice(0, first.messages.length)).toEqual(
        first.messages
      );
      expect(running()[0].title).toBe("Erstes");
    });
  });

  it("goes on after it has stopped halfway", async () => {
    await here(async () => {
      await talk(PLACE, [["Erstes", "Ja."]]);
      const [chat] = running();
      // Copied, but not yet taken away.
      db.of("AssistantPastChat").set(String(chat._id), { ...chat });
      expect((await mine()).chats).toHaveLength(1);
      await putAside(PLACE);
      expect(running()).toEqual([]);
      expect(past()).toHaveLength(1);
      await resumeChat(ANNA, String(chat._id));
      expect(running()).toHaveLength(1);
      expect(past()).toEqual([]);
    });
  });
});

describe("„Frühere Gespräche“", () => {
  it("are named after the first question, until somebody renames them", async () => {
    await here(async () => {
      const long = `Wie viele Meter ${"Kabel ".repeat(30)}brauchen wir?`;
      await talk(PLACE, [[long, "Viele."]]);
      await putAside(PLACE);
      const [{ id, title }] = (await mine()).chats;
      expect(title.length).toBeLessThanOrEqual(80);
      expect(title).toMatch(/^Wie viele Meter Kabel .*Kabel …$/);
      expect(await renameChat(ANNA, id, "  Kabel \n Meier ")).toBe(
        "Kabel Meier"
      );
      expect((await mine()).chats[0].title).toBe("Kabel Meier");
      expect(await renameChat(ANNA, id, "  ")).toBeNull();
      expect(await renameChat(EVA, id, "Meins")).toBeNull();
    });
  });

  it("are found by what both have said, not by what only Claude saw", async () => {
    await here(async () => {
      await talk(PLACE, [["Wo ist das Kabel?", "Im Zählerkasten."]]);
      await putAside(PLACE);
      await talk({ ownerId: ANNA, submitId: null }, [["Wetter?", "Regen."]]);
      const titles = async (search: string) =>
        (await mine({ here: OTHER, search })).chats.map(({ title }) => title);
      expect(await titles("")).toEqual(["Wetter?", "Wo ist das Kabel?"]);
      expect(await titles("kabel zahlerk")).toEqual(["Wo ist das Kabel?"]);
      expect(await titles("Regen")).toEqual(["Wetter?"]);
      for (const hidden of ["Lärchenholz", "Geheimer", "schritte_lesen"]) {
        expect([hidden, await titles(hidden)]).toEqual([hidden, []]);
      }
    });
  });

  it("come page by page, without the one that is open", async () => {
    await here(async () => {
      for (let index = 0; index < CHATS_PER_PAGE + 3; index += 1) {
        await talk(PLACE, [[`Frage ${index}`, "Ja."]]);
        await putAside(PLACE);
      }
      await talk(PLACE, [["Die offene", "Ja."]]);
      Array.from(db.of("AssistantPastChat").values()).forEach((chat, index) => {
        chat.lastAt = new Date(Date.now() - (100 - index) * 60_000);
      });
      const first = await mine({ here: PROJECT });
      expect(first.chats).toHaveLength(CHATS_PER_PAGE);
      expect(first.chats[0].title).toBe(`Frage ${CHATS_PER_PAGE + 2}`);
      const second = await mine({
        here: PROJECT,
        before: new Date(first.next!),
      });
      expect(second.chats.map(({ title }) => title)).toEqual([
        "Frage 2",
        "Frage 1",
        "Frage 0",
      ]);
      expect(second.next).toBeNull();
      // From elsewhere the one going on in the project is there, too.
      expect((await mine()).chats[0]).toMatchObject({
        title: "Die offene",
        isRunning: true,
      });
    });
  });

  it("are closed for everybody else and in every other company", async () => {
    await here(async () => {
      await talk(PLACE, [["Wo ist das Kabel?", "Im Lager."]]);
      await putAside(PLACE);
    });
    const id = String(past()[0]._id);
    await here(async () => {
      expect((await mine({}, EVA)).chats).toEqual([]);
      expect(await readOwnChat(EVA, id)).toBeNull();
      expect(await resumeChat(EVA, id)).toBeNull();
      expect(await deleteChat(EVA, id)).toBe(false);
    });
    await there(async () => {
      expect((await mine()).chats).toEqual([]);
      expect(await readOwnChat(ANNA, id)).toBeNull();
      expect(await resumeChat(ANNA, id)).toBeNull();
      expect(await deleteChat(ANNA, id)).toBe(false);
    });
    expect(past()).toHaveLength(1);
  });

  it("leave out Anfragen the person may no longer read", async () => {
    await here(async () => {
      await talk(PLACE, [["Wo ist das Kabel?", "Im Lager."]]);
      await putAside(PLACE);
      expect(await talkedAbout(ANNA)).toEqual([PROJECT]);
      expect((await mine({ submitIds: [] })).chats).toEqual([]);
    });
  });

  it("can be deleted, and go with the Anfrage", async () => {
    await here(async () => {
      await talk(PLACE, [["Eins", "Ja."]]);
      await putAside(PLACE);
      expect(await deleteChat(ANNA, String(past()[0]._id))).toBe(true);
      expect(past()).toEqual([]);

      await talk(PLACE, [["Zwei", "Ja."]]);
      await putAside(PLACE);
      await talk(PLACE, [["Drei", "Ja."]]);
      await talk({ ...PLACE, submitId: OTHER }, [["Vier", "Ja."]]);
      for (const step of ASSISTANT_DELETION) {
        await step.run(PROJECT as never, undefined as never);
      }
      expect(past()).toEqual([]);
      expect(running().map(({ title }) => title)).toEqual(["Vier"]);
    });
  });

  it("say which files are no longer there", async () => {
    const filePath = (name: string) =>
      `/user-upload/dashboard/${PROJECT}/${name}`;
    await here(async () => {
      const upload = (name: string, state: string) =>
        AssistantUpload.create({
          ownerId: ANNA,
          submitId: PROJECT,
          name,
          filePath: filePath(name),
          size: 1,
          state,
        });
      const block = async (name: string, state: string) => ({
        type: "assistant_file",
        name,
        mediaType: "application/pdf",
        bytes: 1,
        sha256: "x",
        id: fileKey(
          {
            submitId: PROJECT,
            kind: "upload",
            itemId: String((await upload(name, state))._id),
          },
          filePath(name)
        ),
      });
      const waiting = await block("wartet.pdf", "open");
      const discarded = await block("weg.pdf", "open");
      const removed = await block("geloescht.pdf", "placed");
      await AssistantUpload.deleteOne({ name: "weg.pdf" });
      const chat = (await openChat(PLACE))!;
      await chat.append({
        messages: [question("Was ist das?", [waiting, discarded, removed])],
      });
      await chat.close();
      await putAside(PLACE);
      const { messages } = (await readOwnChat(ANNA, String(past()[0]._id)))!;
      expect(messages[0].parts.slice(1)).toEqual([
        { type: "file", name: "wartet.pdf" },
        { type: "file", name: "weg.pdf", isGone: true },
        { type: "file", name: "geloescht.pdf", isGone: true },
      ]);
    });
  });
});

describe("the office", () => {
  const TURNS: Parameters<typeof talk>[1] = [
    ["Vorher gefragt", "Vorher gesagt"],
    ["Mit Hinweis", "Darf man lesen", true],
    ["Wieder ohne", "Bleibt verborgen"],
    ["Noch einmal mit", "Auch lesbar", true],
  ];
  const textOf = (value: unknown) => JSON.stringify(value);

  it("reads only what was asked below the notice", async () => {
    await here(async () => {
      await talk(PLACE, TURNS);
      const [entry] = await listForOffice(PROJECT);
      expect(entry).toMatchObject({
        ownerId: ANNA,
        questions: 2,
        hasLeft: false,
      });
      expect(textOf(entry)).not.toContain("gefragt");
      const chat = await readForOffice(PROJECT, entry.id);
      expect(chat!.title).toBe("Mit Hinweis");
      expect(
        chat!.messages.map(({ parts }) => (parts[0] as { text: string }).text)
      ).toEqual([
        "Mit Hinweis",
        "Darf man lesen",
        "Noch einmal mit",
        "Auch lesbar",
      ]);
      expect(textOf(chat)).not.toMatch(/Vorher|verborgen|Lärchen|Denkt nach/);
      // The same once it lies aside.
      await putAside(PLACE);
      const aside = await readForOffice(PROJECT, entry.id);
      expect(aside!.messages).toEqual(chat!.messages);
    });
  });

  it("finds nothing without the notice, outside of projects or elsewhere", async () => {
    await here(async () => {
      await talk(PLACE, [["Ohne", "Hinweis"]]);
      await talk({ ownerId: EVA, submitId: null }, [["Mit", "Hinweis", true]]);
      expect(await listForOffice(PROJECT)).toEqual([]);
      for (const { _id } of running()) {
        expect(await readForOffice(PROJECT, String(_id))).toBeNull();
      }
      await talk({ ...PLACE, submitId: OTHER }, TURNS);
      const [{ id }] = await listForOffice(OTHER);
      expect(await readForOffice(PROJECT, id)).toBeNull();
    });
    await there(async () => {
      expect(await listForOffice(OTHER)).toEqual([]);
    });
  });

  it("keeps its part when somebody leaves, and nothing else", async () => {
    await switchOn("assistantOfficeReads");
    await here(async () => {
      await talk(PLACE, TURNS, [card("v1", "Hallo")]);
      await talk({ ...PLACE, submitId: OTHER }, [["Nur", "für mich"]]);
      await putAside({ ...PLACE, submitId: OTHER });
      await talk({ ownerId: ANNA, submitId: null }, [["Privat", "Ja", true]]);
      await talk({ ...PLACE, ownerId: EVA }, [["Eva fragt", "Ja"]]);
      const before = await listForOffice(PROJECT);
      const read = await readForOffice(PROJECT, before[0].id);

      await leaveAssistant(ANNA);
      expect(running().map(({ title }) => title)).toEqual(["Eva fragt"]);
      expect(past()).toHaveLength(1);
      expect(textOf(past())).not.toMatch(
        /Vorher|verborgen|Lärchen|Denkt nach|Geheimer|Privat|für mich/
      );
      const after = await readForOffice(PROJECT, before[0].id);
      expect(after!.hasLeft).toBe(true);
      expect(after!.messages).toEqual(read!.messages);
      // Not even the person gets to it any more.
      expect((await mine()).chats).toEqual([]);
      expect(await readOwnChat(ANNA, before[0].id)).toBeNull();
      expect(await resumeChat(ANNA, before[0].id)).toBeNull();
    });
  });

  it("keeps nothing of them if it may not read", async () => {
    await here(async () => {
      await talk(PLACE, TURNS);
      await putAside(PLACE);
      await talk(PLACE, TURNS);
      await leaveAssistant(ANNA);
      expect(running()).toEqual([]);
      expect(past()).toEqual([]);
    });
  });
});
