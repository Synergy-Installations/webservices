"use client";

import { useState } from "react";
import {
  HELP_LIMITS,
  type HelpState,
} from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import { ActionButton, ProblemText, TextField } from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { useT } from "../../shared/language/useT";

const FAILED =
  "Das hat nicht geklappt. Ihr Text steht noch da, bitte gleich noch einmal versuchen.";

/** Writing more to a question, or saying that it is done. */
export const HelpReply = ({
  state,
  label,
  send,
}: {
  state: HelpState;
  /** „Antwort an Maria Huber“ */
  label: string;
  send: (
    what: { text: string } | { isDone: true }
  ) => PromiseLike<{ error?: unknown }>;
}) => {
  const t = useT();
  const [text, setText] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const doIt = async (what: { text: string } | { isDone: true }) => {
    setIsBusy(true);
    setProblem(null);
    const { error } = await send(what);
    setIsBusy(false);
    if (error) setProblem(settingsProblem(error, FAILED).message);
    else setText("");
  };

  return (
    <div className="mt-3 flex flex-col gap-3">
      <TextField
        label={label}
        rows={3}
        maxLength={HELP_LIMITS.text}
        value={text}
        onChange={setText}
      />
      <ProblemText>{t(problem)}</ProblemText>
      <div className="flex flex-wrap gap-2">
        <ActionButton
          isBusy={isBusy}
          disabled={!text.trim()}
          onClick={() => doIt({ text })}
        >
          {t("Senden")}
        </ActionButton>
        {state !== "closed" && (
          <ActionButton
            variant="quiet"
            disabled={isBusy || !!text.trim()}
            onClick={() => doIt({ isDone: true })}
          >
            {t("Ist erledigt")}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

export default HelpReply;
