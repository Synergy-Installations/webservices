"use client";

import {
  useTryAssistantMutation,
  useTryProcessMutation,
} from "@com.synergy/frontend-backend-dashboard/api/processes";
import {
  hasProject,
  type Process,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import type { TryLine } from "@com.synergy/frontend-backend-dashboard/processes/tryProcess";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useState } from "react";
import { AskFirst } from "../calendar/AskFirst";
import { ProjectPicker } from "../daily/ProjectPicker";
import { ActionButton, ProblemText, SelectField } from "../offers/fields";
import { answerText } from "../orders/answerText";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { BlockIcon } from "./blockLook";
import { useDollars } from "./RunCard";

/** The assistant reads the project and says what it would do; does nothing. */
const RealAssistant = ({
  process,
  submitId,
  blockId,
  onResult,
}: {
  process: Process;
  submitId: string;
  blockId: string;
  /** What came out decides how it goes on. */
  onResult: (result: string) => void;
}) => {
  const t = useT();
  const dollars = useDollars();
  const [ask, { data, error, isLoading }] = useTryAssistantMutation();
  const answer = data?.data;
  return (
    <div className="mt-2 space-y-2">
      {isLoading ? (
        <p role="status" className="text-sm text-gray-600">
          {t("Der Assistent liest das Projekt …")}
        </p>
      ) : (
        <AskFirst
          className={buttonClasses("secondary")}
          question={t(
            "Claude wird dafür wirklich gefragt, das kostet ein wenig. Geändert und gesendet wird nichts."
          )}
          yes={t("Ja, fragen")}
          onYes={async () => {
            const result = await ask({ process, submitId, blockId });
            const found = result.data?.data.result;
            if (found) onResult(found);
          }}
        >
          {t(answer ? "Noch einmal wirklich fragen" : "Wirklich fragen")}
        </AskFirst>
      )}
      {answer && (
        <div className="space-y-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-900">
          {answer.problem ? (
            <p className="text-red-700">{t(answer.problem)}</p>
          ) : (
            <>
              <p className="whitespace-pre-line break-words">
                <span className="text-gray-600">{t("Ergebnis:")} </span>
                {answer.result}
              </p>
              {answer.why && (
                <p className="break-words text-gray-600">{answer.why}</p>
              )}
            </>
          )}
          {answer.wanted.length > 0 && (
            <ul className="space-y-1.5">
              {answer.wanted.map(({ words, text, why, isCard }, index) => (
                <li key={index} className="break-words">
                  <span className="font-medium">{t(text) || t(words)}</span>
                  <span className="block text-gray-600">
                    {[
                      t(
                        isCard
                          ? "Käme als Vorschlag ins Büro."
                          : "Hätte er von selbst getan."
                      ),
                      why,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-gray-600">
            {t(`Das hat ungefähr ${dollars(answer.cost)} Dollar gekostet.`)}
          </p>
        </div>
      )}
      <ProblemText>{error && t(answerText(error))}</ProblemText>
    </div>
  );
};

const Line = ({
  line,
  process,
  submitId,
  onChoose,
}: {
  line: TryLine;
  process: Process;
  submitId: string | null;
  onChoose: (choice: string) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { kind, words, text, detail, isProblem, choices, chosen } = line;
  return (
    <li className="flex items-start gap-3">
      <BlockIcon kind={kind} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="break-words font-medium text-gray-900">{words}</p>
        <p
          className={`whitespace-pre-line break-words ${isProblem ? "text-red-700" : "text-gray-700"}`}
        >
          {text}
        </p>
        {detail && (
          <p className="mt-1 whitespace-pre-line break-words rounded-lg bg-gray-50 p-2 text-gray-700">
            {detail}
          </p>
        )}
        {choices.length > 1 && (
          <SelectField
            className="mt-2 max-w-sm"
            label={t("Weiter mit")}
            value={chosen}
            options={Object.fromEntries(
              choices.map(({ key, label }) => [key, label])
            )}
            onChange={onChoose}
          />
        )}
        {kind === "assistant" && submitId && isOn("processAssistant") && (
          <RealAssistant
            process={process}
            submitId={submitId}
            blockId={line.blockId}
            onResult={onChoose}
          />
        )}
      </div>
    </li>
  );
};

/** „Probelauf“: plays it through with a project. Sends and changes nothing. */
export const TryPanel = ({ process }: { process: Process }) => {
  const t = useT();
  const [submitId, setSubmitId] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [tryOut, { data, error, isLoading, reset }] = useTryProcessMutation();
  const isAboutProject = hasProject(process.trigger);
  const outcome = data?.data;
  const run = (next: Record<string, string>) => {
    setChoices(next);
    void tryOut({ process, submitId, choices: next });
  };
  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm text-gray-700">
        {t(
          "Hier sehen Sie Schritt für Schritt, was geschehen würde. Es wird nichts gesendet und nichts geändert."
        )}
      </p>
      {isAboutProject && (
        <ProjectPicker
          label={t("Mit welchem Projekt? Leer: mit erfundenen Angaben")}
          value={submitId}
          onChange={(next) => {
            setSubmitId(next);
            setChoices({});
            reset();
          }}
        />
      )}
      <ActionButton isBusy={isLoading} onClick={() => run({})}>
        {t(outcome ? "Von vorne durchspielen" : "Durchspielen")}
      </ActionButton>
      <ProblemText>{error && t(answerText(error))}</ProblemText>
      {outcome && (
        <div role="status" className="space-y-4">
          <p className="text-sm text-gray-700">
            {outcome.project
              ? t(`Durchgespielt mit: ${outcome.project}`)
              : t("Durchgespielt mit erfundenen Angaben")}
          </p>
          {outcome.starts === false && (
            <p className="text-sm text-amber-900">
              {t(
                "Bei diesem Projekt würde der Ablauf nicht von selbst beginnen: Die Bedingungen am Anfang stimmen nicht."
              )}
            </p>
          )}
          <ol className="space-y-4">
            {outcome.lines.map((line) => (
              <Line
                key={line.blockId}
                line={line}
                process={process}
                submitId={submitId}
                onChoose={(choice) =>
                  run({ ...choices, [line.blockId]: choice })
                }
              />
            ))}
          </ol>
          <p className="text-sm font-medium text-gray-900">
            {t("Hier ist der Ablauf zu Ende.")}
          </p>
        </div>
      )}
    </div>
  );
};

export default TryPanel;
