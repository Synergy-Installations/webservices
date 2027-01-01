/**
 * One call of the route behind the assistant in the dashboard: takes a
 * question into the stored conversation, or goes on with the last one, and
 * lets Claude answer. Server only.
 */
import type { AssistantEvent, EmitEvent } from "./events";
import {
  type AssistantFile,
  type FileBlock,
  fileShelf,
  type LoadFile,
} from "./files";
import {
  ChatLostError,
  type ChatPlace,
  MAX_CONTEXT_TOKENS,
  openChat,
  type OpenChat,
} from "./chatStore";
import { filesIn, questionMessages } from "./history";
import { type DashboardAssistantFeature, mayAskInDashboard } from "./limits";
import { nowInVienna } from "./now";
import type { AssistantProposal } from "./proposals";
import { withoutContactData } from "./redact";
import { type Assistant, runAssistant, type RunDeps } from "./run";

/** Room for a pasted mail. */
export const MAX_QUESTION_CHARS = 10_000;
/** How often we look whether the person has pressed „Anhalten“. */
const STOP_POLL_MS = 1_500;

export interface ChatQuestion {
  /** As typed; phone numbers and e-mail addresses are taken out here. */
  text: string;
  /** Files the person has added, for `loadFile`. */
  files?: readonly AssistantFile[];
  /**
   * Lines of our own about where the person is: „Offen ist der Reiter
   * Dokumente.“ No names or other foreign text, Claude trusts these.
   */
  situation?: readonly string[];
  /** Foreign text to it: title and customer of the open Anfrage. */
  material?: string;
  /**
   * Foreign text that is the same for every question. It goes into the
   * conversation once, and again only after somebody has changed it.
   */
  background?: string;
  /** „Das Büro kann dieses Gespräch lesen“ stood above the question. */
  noticed?: boolean;
}

export interface ChatRequest<Context> {
  place: ChatPlace;
  /** Null: go on, after `continue` or an error. */
  question: ChatQuestion | null;
  assistant: Assistant<Context> & { feature: DashboardAssistantFeature };
  context: Context;
  emit: EmitEvent;
  loadFile?: LoadFile;
  deps?: RunDeps & { mayAsk?: typeof mayAskInDashboard };
}

const OUTCOMES: Partial<Record<AssistantProposal["state"], string>> = {
  done: "ausgeführt",
  rejected: "von der Person verworfen",
  practised:
    "von der Person bestätigt, aber nur geübt: Im Beispielprojekt ändert so eine Karte nichts",
  failed: "fehlgeschlagen",
  old: "nie entschieden und nicht mehr ausführbar, weil das Gespräch beiseitegelegt war. Schlag es neu vor, falls es noch gebraucht wird",
};

/** What became of the cards: ids for the system message, reasons apart. */
function newsOf(proposals: readonly AssistantProposal[]) {
  return {
    lines: proposals.map(
      ({ id, state }) => `Vorschlag ${id}: ${OUTCOMES[state]}.`
    ),
    // May name people or things from the project.
    reasons: proposals
      .filter(({ state, reason }) => state === "failed" && reason)
      .map(({ id, reason }) => `${id} ist fehlgeschlagen: ${reason}`),
  };
}

/** Puts the question at the end of the conversation. */
async function addQuestion(
  chat: OpenChat,
  question: ChatQuestion,
  load: LoadFile | undefined
): Promise<void> {
  const shelf = fileShelf(load, filesIn(chat.history), chat.goneFiles);
  const files: FileBlock[] = [];
  const problems: string[] = [];
  const sent = question.files ?? [];
  for (let index = 0; index < sent.length; index += 1) {
    const block = await shelf.add(sent[index]);
    if ("problem" in block) {
      problems.push(`Datei ${index + 1} von ${sent.length}: ${block.problem}`);
    } else files.push(block);
  }
  const news = newsOf(chat.news);
  const background = withoutContactData(question.background ?? "").trim();
  const isKnown = chat.history.some(
    ({ role, content }) =>
      role === "user" &&
      content.some(
        (block) => block.type === "text" && block.text.includes(background)
      )
  );
  const material = [!isKnown && background, question.material, ...news.reasons]
    .filter(Boolean)
    .join("\n\n");
  const messages = questionMessages(chat.history, {
    text: withoutContactData(question.text.trim()),
    files,
    ...(material ? { material: withoutContactData(material) } : {}),
    situation: [
      `Jetzt ist ${nowInVienna()}.`,
      ...(question.situation ?? []),
      ...news.lines,
      ...problems,
    ],
  });
  await chat.append({ messages, told: true, noticed: question.noticed });
  chat.history.push(...messages);
}

/**
 * Answers everything through `emit`, also what goes wrong; for `eventStream`.
 * Goes on if the browser has gone: the answer is there when the person comes
 * back.
 */
export async function runChat<Context>({
  place,
  question,
  assistant,
  context,
  emit,
  loadFile,
  deps: { mayAsk = mayAskInDashboard, ...deps } = {},
}: ChatRequest<Context>): Promise<void> {
  const fail = (
    code: Extract<AssistantEvent, { type: "error" }>["code"],
    retry = false
  ) => emit({ type: "error", code, retry });

  if (question && question.text.length > MAX_QUESTION_CHARS) {
    return fail("too_long");
  }
  if (
    !(await mayAsk({
      feature: assistant.feature,
      ownerId: place.ownerId,
      isNew: !!question,
    }))
  ) {
    return fail("limit_reached");
  }
  const chat = await openChat(place);
  if (!chat) return fail("busy", true);

  // The browser may answer the last event with the next call at once. So it
  // only goes out when the conversation is free again.
  let last: AssistantEvent | null = null;
  const hold: EmitEvent = (event) => {
    if (["continue", "done", "error"].includes(event.type)) last = event;
    else emit(event);
  };
  const stop = new AbortController();
  let isAsking = false;
  const poll = setInterval(() => {
    if (isAsking) return;
    isAsking = true;
    chat
      .isStopped()
      .then((isStopped) => {
        if (isStopped) stop.abort();
      })
      .catch(() => {})
      .then(() => {
        isAsking = false;
      });
  }, STOP_POLL_MS);

  try {
    if (question) {
      if (chat.contextTokens > MAX_CONTEXT_TOKENS) return fail("chat_full");
      await addQuestion(chat, question, loadFile);
    }
    const files = fileShelf(loadFile, filesIn(chat.history), chat.goneFiles);
    await runAssistant({
      assistant,
      context,
      messages: chat.history,
      emit: hold,
      save: (step) => chat.append({ ...step, goneFiles: files.gone() }),
      signal: stop.signal,
      files,
      nextProposal: chat.nextProposal,
      whenTimeIsUp: "continue",
      deps,
    });
  } catch (error) {
    if (!(error instanceof ChatLostError)) throw error;
    // Reset or taken over: whoever did it sees the new state already.
    last = { type: "error", code: "busy", retry: true };
  } finally {
    clearInterval(poll);
    await chat.close().catch((error: unknown) => {
      console.error("ASSISTANT_CHAT_NOT_CLOSED", error);
    });
    if (last) emit(last);
  }
}
