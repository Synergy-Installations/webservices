import { useEffect, useMemo, useState } from "react";
import { useAppDispatch } from "@com.synergy/frontend-backend-dashboard/hooks";
import type {
  AssistantQuestion,
  AssistantTransport,
} from "../../assistant/session";
import {
  type AssistantControls,
  storedTransport,
  useAssistant,
} from "../../assistant/useAssistant";
import { useIsApp } from "../billing/inApp";
import type { Exercise } from "../tour/context";
import { reloadPage } from "./reload";
import { resultLink, type ResultLink } from "./resultLink";
import { importOfCard, useImportHelp } from "./useImportHelp";

const URL = "/api/dashboard/assistant";

/** Before the conversation is seen: nothing is loaded. */
const IDLE: AssistantTransport = {
  send: () => Promise.reject(new Error("not open")),
};

export interface Talk extends AssistantControls {
  /** Half-written question. */
  draft: string;
  setDraft: (text: string) => void;
  /** To what the last card has made. */
  result: ResultLink | null;
  /** It was on the screen and stays loaded. */
  wasShown: boolean;
}

/**
 * The conversation that belongs to the page: one per Anfrage, one for
 * everything else. Lives above the pages, so an answer goes on and a question
 * stays while someone changes the tab.
 */
export function useTalk({
  submitId,
  page,
  isShown,
  exercise,
}: {
  submitId: string | null;
  /** Address of the open page, for Claude. */
  page: string;
  isShown: boolean;
  /** A step of the „Rundgang“: what was typed before stays as it was. */
  exercise: Exercise | null;
}): Talk {
  const name = exercise?.key ?? submitId ?? "all";
  const saved = exercise?.saved ?? null;
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (isShown) setShown(name);
  }, [isShown, name]);
  const wasShown = shown === name;

  const dispatch = useAppDispatch();
  const isApp = useIsApp();
  const transport = useMemo(
    () =>
      !wasShown
        ? IDLE
        : (saved ??
          storedTransport({
            url: URL,
            submitId,
            always: isApp ? { isApp } : {},
          })),
    [wasShown, saved, submitId, isApp]
  );
  const [result, setResult] = useState<(ResultLink & { of: string }) | null>(
    null
  );
  const helpImport = useImportHelp();
  const controls = useAssistant({
    transport,
    onExecuted: ({ action }, data) => {
      dispatch(reloadPage());
      const link = resultLink(action, data);
      if (link) setResult({ ...link, of: name });
      const importId = importOfCard(action);
      if (importId) void helpImport(importId);
    },
  });

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  return {
    ...controls,
    ask: (question: AssistantQuestion) => {
      setResult(null);
      return controls.ask({
        ...question,
        data: {
          ...question.data,
          page,
          // Counted by the server: only a few of them ask Claude.
          ...(exercise ? { tour: true } : {}),
          // It stands above the field (Conversation): the server counts only
          // questions that say so.
          ...(controls.info?.officeReads ? { officeNotice: true } : {}),
        },
      });
    },
    result: result?.of === name ? result : null,
    draft: drafts[name] ?? "",
    setDraft: (text) => setDrafts((current) => ({ ...current, [name]: text })),
    wasShown,
  };
}
