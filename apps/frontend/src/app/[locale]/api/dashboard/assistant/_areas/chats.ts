import { z } from "zod";
import type { StoredConversation } from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import {
  type AssistantKeeping,
  FREE_KEEP_RULES,
  KEEP_NAMES,
  KEEP_RULES,
  type KeepRule,
  type SubmitKeeping,
} from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import {
  countWithKeeping,
  countWithSubmitKeeping,
} from "@com.synergy/frontend-backend-dashboard/assistant/keepingStore";
import type {
  ChatList,
  NamedEntry,
  ReadChat,
} from "@com.synergy/frontend-backend-dashboard/assistant/pastChats";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  MAX_TITLE,
  textOfParts,
} from "@com.synergy/frontend-backend-dashboard/assistant/talkText";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as keepingRoute } from "../../settings/assistant-keeping/route";
import { GET as submitKeepingRoute } from "../../submits/[id]/assistant-keeping/route";
import { assistantRoute } from "../../_company";
import { readRoute, type ToolContext } from "../_context";
import { currentConversation } from "../_current";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, id } from "../_tools/_inputs";
import { GET as chatRoute } from "../chats/[chatId]/route";
import { GET as chatsRoute } from "../chats/route";
import { needed, readingTool, weighty } from "./_area";

/** „Gespräche“: what the person has talked about with the assistant before. */

/** For one answer; the end of a long conversation matters most. */
const MAX_CHARS = 30_000;

const readKept = (context: ToolContext, submitId?: string) =>
  submitId
    ? readRoute<SubmitKeeping>(context, submitKeepingRoute, {
        path: `submits/${submitId}/assistant-keeping`,
        params: { id: submitId },
      })
    : readRoute<AssistantKeeping>(context, keepingRoute, {
        path: "settings/assistant-keeping",
      });

const readChat = (context: ToolContext, chatId: string) =>
  readRoute<ReadChat>(context, chatRoute, {
    path: `assistant/chats/${chatId}`,
    params: { chatId },
  });

export const readChats = readingTool({
  name: "gespraeche_lesen",
  text: "Frühere Gespräche dieser Person mit dir und wie lange sie bleiben. Gespräche anderer liest du nie. Weiterführen geht nur im Fenster des Assistenten: Uhr oben, „Frühere Gespräche“.",
  status: "Sieht frühere Gespräche durch …",
  uses: ["kennung", "suche", "seite"],
  readings: {
    liste: {
      text: "Frühere Gespräche, das letzte zuerst. Mit `suche` nur die, in denen diese Wörter vorkommen.",
      route: chatsRoute,
      at: ({ suche, seite }, { submitId }) => ({
        path: "assistant/chats",
        query: {
          search: suche,
          before: seite,
          submitId: submitId ?? undefined,
        },
      }),
      pick: ({ chats, next }: ChatList<NamedEntry>) =>
        chats.length
          ? {
              gespraeche: chats.map(({ id, title, project, lastAt }) => ({
                kennung: id,
                titel: title,
                projekt: project ?? "ohne Projekt",
                zuletzt: lastAt,
              })),
              weiter: next,
            }
          : null,
    },
    eines: {
      text: "Was in einem früheren Gespräch steht (`kennung` aus der Liste). Es kann überholt sein: Den heutigen Stand liest du mit den anderen Werkzeugen.",
      route: chatRoute,
      at: ({ kennung }) => {
        const chatId = needed(kennung, "Nenn die `kennung` aus der Liste.");
        return { path: `assistant/chats/${chatId}`, params: { chatId } };
      },
      pick: ({ title, project, lastAt, kept, messages }: ReadChat) => {
        const said = messages
          .map(
            ({ role, parts }) =>
              `${role === "user" ? "Person" : "Du"}: ${textOfParts(parts)}`
          )
          .join("\n\n");
        return {
          titel: title,
          projekt: project ?? "ohne Projekt",
          zuletzt: lastAt,
          aufbewahrung: kept,
          verlauf: said.slice(-MAX_CHARS),
          gekuerzt: said.length > MAX_CHARS || undefined,
        };
      },
    },
    dieses: {
      text: "Wie lange das jetzige Gespräch bleibt und ob Administratoren der Firma es lesen können.",
      route: assistantRoute(currentConversation),
      at: (_, { submitId }) => ({
        path: "assistant",
        query: { submitId: submitId ?? undefined },
      }),
      pick: ({ kept, officeReads }: StoredConversation) => ({
        aufbewahrung: kept,
        lesbarFuerAdministratoren: officeReads,
      }),
    },
  },
});

export const changeChat = proposeTool({
  name: "gespraech_aendern",
  description:
    "Karte: einem früheren Gespräch der Person einen anderen Namen geben oder es löschen (`kennung` aus gespraeche_lesen).",
  input: z.object({
    kennung: id("Kennung des Gesprächs"),
    name: z.string().trim().min(1).max(MAX_TITLE).optional(),
    loeschen: z.boolean().optional(),
  }),
  status: "Sieht das Gespräch nach …",
  async run({ kennung: chatId, name, loeschen }, context: ToolContext) {
    const { title, project } = await readChat(context, chatId);
    const which = cardLines(
      { label: say("Gespräch"), value: title },
      { label: say("Anfrage"), value: project ?? "" }
    );
    if (loeschen) {
      return weighty({
        title: say("Gespräch löschen"),
        verb: say("Löschen"),
        lines: which,
        meaning: {
          what: say(
            "Das Gespräch ist weg. Was Sie damit im Projekt gemacht haben, bleibt."
          ),
          who: say("Betroffen sind nur Sie."),
          undo: say("Danach ist es endgültig weg."),
        },
        action: proposalAction("remove_pastChat", { chatId }),
      });
    }
    return {
      title: say("Gespräch umbenennen"),
      lines: [
        ...which,
        {
          label: say("Neuer Name"),
          value: needed(name, "Nenn den neuen Namen."),
          edit: { field: "title", type: "text", maxLength: MAX_TITLE },
        },
      ],
      action: proposalAction(
        "chatName",
        { chatId },
        { title: needed(name, "Nenn den neuen Namen.") }
      ),
    };
  },
});

const ruleWords = (rules: readonly KeepRule[]) =>
  rules.map((rule) => `${rule} = ${KEEP_NAMES[rule]}`).join(", ");

export const changeKeeping = proposeTool({
  name: "gespraeche_behalten",
  description: `Karte: wie lange Gespräche mit dem Assistenten bleiben, gezählt ab der letzten Nachricht. Mit \`anfrage\` nur für dieses Projekt, sonst für die Firma. ${ruleWords(KEEP_RULES)}. Wird eine Frist kürzer, zählt die Karte, was sofort wegfällt.`,
  input: z.object({
    anfrage,
    projekt: z
      .enum(KEEP_RULES)
      .nullable()
      .describe("Gespräche zu Projekten; null mit `anfrage`: wie in der Firma")
      .optional(),
    andere: z
      .enum(FREE_KEEP_RULES as [KeepRule, ...KeepRule[]])
      .describe("Gespräche ohne Projekt; nicht zusammen mit `anfrage`")
      .optional(),
  }),
  status: "Sieht nach, wie lange Gespräche bleiben …",
  async run({ anfrage: submitId, projekt, andere }, context: ToolContext) {
    const nameOf = (rule: KeepRule | null) =>
      say(rule ? KEEP_NAMES[rule] : "Wie in der Firma");
    const meaning = (count: number | null) => ({
      what:
        count === null
          ? say("Es wird nichts früher gelöscht als bisher.")
          : say(
              `So viele Gespräche werden sofort gelöscht: ${count}. Weitere folgen, sobald sie alt genug sind.`
            ),
      who: say(
        "Betroffen sind alle, die den Assistenten gefragt haben, auch Kunden und Subfirmen."
      ),
      undo:
        count === null
          ? say("Sie können das jederzeit wieder zurückstellen.")
          : say("Gelöschte Gespräche kommen nicht wieder."),
    });
    const confirmed = (count: number | null) =>
      count === null ? {} : { confirmed: count };
    const line = (label: string, before: string, after: string) =>
      before === after
        ? null
        : { label: say(label), value: say(`${after}\nBisher: ${before}`) };

    if (submitId) {
      if (projekt === undefined) {
        throw new ToolError("Nenn in `projekt`, wie lange sie bleiben sollen.");
      }
      const { own } = (await readKept(context, submitId)) as SubmitKeeping;
      if (own === projekt) {
        throw new ToolError("Das ist schon so eingestellt.");
      }
      const count = await countWithSubmitKeeping(submitId, projekt);
      return weighty({
        title: say("Gespräche zu diesem Projekt behalten"),
        verb: say("Speichern"),
        lines: cardLines(
          await projectLine(context, submitId),
          line("Gespräche zu einem Projekt", nameOf(own), nameOf(projekt))
        ),
        meaning: meaning(count),
        action: proposalAction(
          count === null ? "submitKeepingLonger" : "submitKeepingShorter",
          { submitId },
          { own: projekt, ...confirmed(count) }
        ),
      });
    }
    const before = (await readKept(context)) as AssistantKeeping;
    const next = {
      projects: projekt ?? before.projects,
      others: (andere ?? before.others) as AssistantKeeping["others"],
    };
    if (next.projects === before.projects && next.others === before.others) {
      throw new ToolError("Das ist schon so eingestellt.");
    }
    const count = await countWithKeeping(next);
    return weighty({
      title: say("Gespräche mit dem Assistenten behalten"),
      verb: say("Speichern"),
      lines: cardLines(
        line(
          "Gespräche zu einem Projekt",
          nameOf(before.projects),
          nameOf(next.projects)
        ),
        line(
          "Alle anderen Gespräche",
          nameOf(before.others),
          nameOf(next.others)
        )
      ),
      meaning: meaning(count),
      action: proposalAction(
        count === null ? "keepingLonger" : "keepingShorter",
        {},
        { ...next, ...confirmed(count) }
      ),
    });
  },
});
