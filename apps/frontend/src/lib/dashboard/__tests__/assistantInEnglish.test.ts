/**
 * The window of the assistant on an English page, with cards in every state:
 * no German word of ours may be left. What the server puts on a card is
 * checked in assistantCards.test.ts and assistantAreas.test.ts.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import {
  KEEP_RULES,
  KEPT_SENTENCES,
} from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import { placeOf } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type {
  ProposalDraft,
  ProposalState,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { wordsIn } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { EnglishWords } from "@com.synergy/frontend-ui/language/EnglishWords";
import type { AssistantMessage } from "../../../../../../packages/frontend/ui/src/assistant/session";
import { Conversation } from "../../../../../../packages/frontend/ui/src/dashboard/assistant/Conversation";
import type { NewFiles } from "../../../../../../packages/frontend/ui/src/dashboard/assistant/useFiles";
import type { Talk } from "../../../../../../packages/frontend/ui/src/dashboard/assistant/useTalk";
import { shownWords, stillGerman } from "../testing/stillGerman";

vi.mock("@com.synergy/frontend-shared-internationalization/routing", () => ({
  Link: ({ children }: { children: unknown }) =>
    createElement("a", null, children as string),
}));

vi.mock(
  "../../../../../../packages/frontend/ui/src/dashboard/assistant/useListUpload",
  () => ({
    useListUpload: () => ({
      isPossible: true,
      isBusy: false,
      percent: 40,
      problem: null,
      start: async () => {},
    }),
  })
);

const t = wordsIn("en");
const SUBMIT = "a".repeat(24);
const nothing = () => {};

/** Made on an English page, like the server makes them. */
const release: ProposalDraft = {
  title: t("Rechnung freigeben"),
  verb: t("Freigeben"),
  lines: [
    { label: t("Rechnung"), value: "Xyz" },
    {
      label: t("Grund"),
      value: "",
      edit: { field: "reason", type: "longText" },
    },
  ],
  meaning: {
    what: t(
      "Die Rechnung bekommt ihre Nummer und lässt sich danach nicht mehr ändern."
    ),
    who: t("Betroffen ist Xyz; verschickt wird dabei noch nichts."),
    undo: t("Rückgängig geht das nur mit einer Stornorechnung."),
  },
  action: proposalAction(
    "invoiceRelease",
    { submitId: SUBMIT, invoiceId: SUBMIT },
    { action: "release" }
  ),
};
const { meaning: _, verb: _verb, ...light } = release;

const card = (
  id: string,
  state: ProposalState,
  draft = release,
  reason?: string
) => ({
  type: "proposal" as const,
  proposal: { ...draft, id, state, reason },
});

const MESSAGES: AssistantMessage[] = [
  {
    id: "1",
    role: "user",
    parts: [
      { type: "text", text: "Xyz" },
      { type: "file", name: "xyz.pdf", isGone: true },
    ],
  },
  {
    id: "2",
    role: "assistant",
    note: "stopped",
    parts: [
      card("v1", "open"),
      card("v2", "open", light),
      card("v3", "running"),
      card("v4", "done"),
      card("v5", "rejected"),
      card("v6", "failed", release, "Diese Rechnung gibt es nicht."),
      card("v7", "old"),
    ],
  },
  { id: "3", role: "assistant", note: "cut", parts: [] },
];

const windowFor = (
  role: OrderRole,
  page: string,
  talk: Partial<Talk> = {},
  list: NewFiles["list"] = []
): string =>
  renderToStaticMarkup(
    createElement(
      EnglishWords,
      null,
      createElement(Conversation, {
        role,
        place: placeOf(page),
        layout: "window",
        exercise: null,
        talk: {
          messages: [],
          phase: "ready",
          status: null,
          failure: null,
          info: null,
          draft: "",
          setDraft: nothing,
          result: null,
          wasShown: true,
          ...talk,
        } as Talk,
        files: {
          list,
          mayAdd: true,
          isUploading: false,
          forQuestion: () => ({ names: [], data: {}, told: nothing }),
        } as unknown as NewFiles,
        onAsk: nothing,
        onSortNext: nothing,
        onChooseSubmit: nothing,
        onResumed: nothing,
        onOpen: nothing,
        onClose: nothing,
      })
    )
  );

describe("the window of the assistant in English", () => {
  it.each(["office", "crew", "customer", "guest"] as const)(
    "begins with questions for: %s",
    (role) => {
      for (const page of [
        "/en/dashboard",
        `/en/dashboard/submits/${SUBMIT}`,
        "/en/dashboard/montagekalender",
        "/en/dashboard/einstellungen",
      ]) {
        const html = windowFor(role, page);
        expect(html).toContain("Assistant");
        expect(stillGerman(shownWords(html), [])).toEqual([]);
      }
    }
  );

  it("shows cards in every state", () => {
    const html = windowFor("office", `/en/dashboard/submits/${SUBMIT}`, {
      messages: MESSAGES,
      result: { label: "Entwurf ansehen", href: "/dashboard/submits" },
    });
    expect(html).toContain("Release invoice");
    expect(stillGerman(shownWords(html), [])).toEqual([]);
  });

  it("says how long it is kept and who can read it", () => {
    for (const rule of KEEP_RULES) {
      const html = windowFor("crew", `/en/dashboard/submits/${SUBMIT}`, {
        info: { kept: KEPT_SENTENCES[rule], officeReads: true },
      });
      expect(html).toContain("The office can read this conversation");
      expect(stillGerman(shownWords(html), [])).toEqual([]);
    }
    const html = windowFor("crew", "/en/dashboard", {
      info: { kept: KEPT_SENTENCES["3y"], officeReads: false },
    });
    expect(html).not.toContain("The office can read");
  });

  it("says what it is doing, and what went wrong", () => {
    const doing = windowFor("office", "/en/dashboard", {
      messages: MESSAGES.slice(0, 1),
      phase: "running",
      status: t("Liest Nachrichten …"),
    });
    expect(doing).toContain("Reading messages …");
    expect(stillGerman(shownWords(doing), [])).toEqual([]);
    for (const code of [
      "not_available",
      "no_answer",
      "no_credit",
      "limit_reached",
      "refused",
      "too_long",
      "chat_full",
      "busy",
      "network",
    ] as const) {
      for (const canRetry of [true, false]) {
        const html = windowFor("office", "/en/dashboard", {
          messages: MESSAGES.slice(0, 1),
          failure: { code, canRetry },
        });
        expect([code, stillGerman(shownWords(html), [])]).toEqual([code, []]);
      }
    }
  });

  it("lists new files", () => {
    const states = ["stored", "waiting", "uploading", "failed"] as const;
    const html = windowFor(
      "office",
      "/en/dashboard",
      {},
      states.map((state, index) => ({
        id: String(index),
        name: "xyz.pdf",
        state: state as NewFiles["list"][number]["state"],
        reason:
          state === "failed"
            ? "Hier dürfen Sie keine Dateien ablegen."
            : undefined,
      }))
    );
    expect(html).toContain("xyz.pdf");
    expect(stillGerman(shownWords(html), [])).toEqual([]);
  });
});
