"use client";

import { Check, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import {
  useAnswerRequestMutation,
  useDropRequestFileMutation,
} from "@com.synergy/frontend-backend-dashboard/api/requests";
import {
  REQUEST_LIMITS,
  takesFiles,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import type { AskedRequest } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import { useLanguage, useT } from "../shared/language/useT";
import { ActionButton, ProblemText, TextField } from "../offers/fields";
import { answerText } from "../orders/answerText";
import { focusRing } from "../shared/page/classes";
import { AddFiles } from "./AddFiles";
import { RequestFiles } from "./RequestFiles";
import { useRequestFiles } from "./useRequestFiles";

const Options = ({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) => (
  <div role="radiogroup" aria-label={name} className="grid gap-2">
    {options.map((option) => (
      <label
        key={option.value}
        className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-gray-900 ${
          value === option.value
            ? "border-cyan-700 bg-cyan-50"
            : "border-gray-300 bg-white"
        }`}
      >
        <input
          type="radio"
          name={name}
          checked={value === option.value}
          onChange={() => onChange(option.value)}
          className={`h-5 w-5 shrink-0 accent-cyan-700 ${focusRing}`}
        />
        <span className="min-w-0 break-words">{option.label}</span>
      </label>
    ))}
  </div>
);

/** Hands one request over, or replaces what was handed over. */
export const AnswerForm = ({
  submitId,
  request,
  hasPhotoCheck,
  onDone,
}: {
  submitId: string;
  request: AskedRequest;
  hasPhotoCheck: boolean;
  onDone: () => void;
}) => {
  const t = useT();
  const language = useLanguage();
  const { _id: requestId, kind, answer, drafts } = request;
  const isPhoto = kind === "photo";
  const hasFiles = takesFiles(kind);
  // What is needed again is not handed over a second time by itself.
  const [kept, setKept] = useState<string[]>(
    request.state === "answered"
      ? (answer?.files.map(({ filePath }) => filePath) ?? [])
      : []
  );
  const [text, setText] = useState(
    hasFiles || request.state === "answered" ? (answer?.text ?? "") : ""
  );
  const files = useRequestFiles({ submitId, request, hasPhotoCheck });
  const [drop] = useDropRequestFileMutation();
  const [hand, { isLoading }] = useAnswerRequestMutation();
  const [problem, setProblem] = useState<string | null>(null);

  const shown = [
    ...(answer?.files.filter(({ filePath }) => kept.includes(filePath)) ?? []),
    ...drafts,
  ];
  const remove = async (filePath: string) => {
    setProblem(null);
    if (kept.includes(filePath)) {
      setKept(kept.filter((path) => path !== filePath));
      return;
    }
    const result = await drop({ submitId, requestId, filePath });
    if ("error" in result) setProblem(answerText(result.error));
  };
  const submit = async () => {
    setProblem(null);
    const result = await hand({
      submitId,
      requestId,
      answer: {
        text,
        ...(hasFiles ? { files: shown.map(({ filePath }) => filePath) } : {}),
      },
    });
    if ("error" in result) {
      setProblem(
        answerText(
          result.error,
          "Das hat nicht geklappt. Ihre Eingaben stehen noch da, bitte gleich noch einmal versuchen."
        )
      );
    } else onDone();
  };
  const dayName = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(
      language === "en" ? "en-GB" : "de-AT",
      { weekday: "long", day: "numeric", month: "long", year: "numeric" }
    );
  const isReady = hasFiles ? shown.length > 0 : !!text.trim();

  return (
    <div className="space-y-3">
      {hasFiles ? (
        <>
          <RequestFiles
            submitId={submitId}
            requestId={requestId}
            files={shown}
            previews={files.previews}
            hints={files.hints}
            onRemove={(filePath) => void remove(filePath)}
          />
          {files.sending.length > 0 && (
            <ul className="space-y-2">
              {files.sending.map((entry) => (
                <li key={entry.key} className="text-sm text-gray-900">
                  <p className="break-all">{entry.name}</p>
                  {entry.problem ? (
                    <div className="mt-1">
                      <ProblemText>{t(entry.problem)}</ProblemText>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <ActionButton
                          icon={RotateCcw}
                          onClick={() => files.retry(entry)}
                        >
                          {t("Noch einmal versuchen")}
                        </ActionButton>
                        <ActionButton
                          variant="quiet"
                          icon={X}
                          onClick={() => files.giveUp(entry.key)}
                        >
                          {t("Weglassen")}
                        </ActionButton>
                      </div>
                    </div>
                  ) : (
                    <div
                      role="progressbar"
                      aria-label={t("Wird hochgeladen…")}
                      aria-valuenow={entry.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="mt-1 h-2 overflow-hidden rounded-full bg-gray-200"
                    >
                      <div
                        className="h-full rounded-full bg-cyan-700 transition-[width]"
                        style={{ width: `${Math.max(entry.percent, 4)}%` }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {files.isChecking && (
            <p role="status" className="text-sm text-gray-600">
              {t("Wir sehen kurz nach, ob alles zu erkennen ist…")}
            </p>
          )}
          <AddFiles
            isPhoto={isPhoto}
            hasSome={shown.length > 0}
            disabled={
              isLoading ||
              shown.length + files.sending.length >= REQUEST_LIMITS.files
            }
            onFiles={files.addFiles}
          />
        </>
      ) : kind === "choice" ? (
        <Options
          name={request.title}
          options={request.options.map((value) => ({ value, label: value }))}
          value={text}
          onChange={setText}
        />
      ) : kind === "date" ? (
        <Options
          name={request.title}
          options={request.days.map((value) => ({
            value,
            label: dayName(value),
          }))}
          value={text}
          onChange={setText}
        />
      ) : (
        <TextField
          label={request.title}
          hideLabel
          numeric={kind === "number"}
          unit={request.unit || undefined}
          rows={kind === "text" ? 3 : undefined}
          maxLength={REQUEST_LIMITS.text}
          value={text}
          onChange={setText}
        />
      )}
      <ProblemText>{problem && t(problem)}</ProblemText>
      {(isReady || !hasFiles) && (
        <ActionButton
          variant="primary"
          icon={Check}
          isBusy={isLoading}
          disabled={!isReady || files.isSending}
          className="w-full sm:w-auto"
          onClick={() => void submit()}
        >
          {t("Abgeben")}
        </ActionButton>
      )}
    </div>
  );
};

export default AnswerForm;
