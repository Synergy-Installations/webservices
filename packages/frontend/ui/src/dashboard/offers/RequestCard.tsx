"use client";

import { ExternalLink, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  RequestAction,
  useDeleteMaterialRequestMutation,
  useRunRequestActionMutation,
  useSaveMaterialRequestMutation,
} from "@com.synergy/frontend-backend-dashboard/api/offer";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { UNITS } from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  MaterialRequest,
  parseRequestAnswer,
  parseRequestDraft,
  REQUEST_LIMITS,
  REQUEST_STATUS,
  requestAsText,
  requestStatus,
} from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import {
  formatDay,
  todayInVienna,
  webHref,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  centsToInput,
  formatCents,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { StatusBadge } from "../shared/page/StatusBadge";
import { linkClasses } from "../shared/page/classes";
import { numberText } from "./calculationDraft";
import {
  ActionButton,
  CheckField,
  CopyButton,
  ProblemText,
  Question,
  TextField,
} from "./fields";
import { releaseWords, REQUEST_TONES } from "./offerDisplay";
import { FIELDS_WRONG, Problem, problemOf } from "./problem";
import { useT } from "../shared/language/useT";

type Part = "edit" | "answer" | "delete" | "named" | null;

/** One question to one dealer, from the draft to the answer. */
export const RequestCard = ({
  submitId,
  request,
  place,
}: {
  submitId: string;
  request: MaterialRequest;
  /** Postal code and town of the Anfrage. */
  place: string;
}) => {
  const t = useT();
  const { canManageOffers, canRelease } = useAccess();
  const [run, running] = useRunRequestActionMutation();
  const [remove, removing] = useDeleteMaterialRequestMutation();
  const [part, setPart] = useState<Part>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const key = { submitId, requestId: request._id };
  const status = requestStatus(request);
  const byMail = request.channel === "email";
  const isBusy = running.isLoading || removing.isLoading;

  const act = async (action: RequestAction): Promise<boolean> => {
    setProblem(null);
    const result = await run({ ...key, ...action });
    if (!("error" in result)) {
      setPart(null);
      return true;
    }
    const { message, code } = problemOf(result.error);
    setProblem(message);
    setPart(code === "CUSTOMER_NAMED" ? "named" : null);
    return false;
  };
  /** A mail goes at once; for portal and phone somebody has to do it. */
  const release = async (confirmed: boolean) => {
    const isReleased = await act({
      action: "release",
      revision: request.revision,
      confirmed,
    });
    if (isReleased && byMail) await act({ action: "send" });
  };

  return (
    <section
      aria-label={t(`Anfrage an ${request.partnerName}`)}
      className="border-t border-gray-200 pt-4 first:border-t-0 first:pt-0"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <h3 className="min-w-0 break-words font-semibold text-gray-900">
          {request.partnerName}
        </h3>
        <StatusBadge tone={REQUEST_TONES[status]}>
          {t(REQUEST_STATUS[status])}
        </StatusBadge>
        <span className="text-gray-600">
          {t(
            request.lines.length === 1
              ? "1 Zeile"
              : `${request.lines.length} Zeilen`
          )}
          {releaseWords(request.release) &&
            `, ${t(releaseWords(request.release))}`}
        </span>
      </div>

      {request.answer && part !== "answer" && (
        <div className="mt-2 text-sm text-gray-900">
          <ul>
            {request.lines.map(({ id, name, unit }) => (
              <li key={id} className="flex justify-between gap-4 py-0.5">
                <span className="min-w-0 break-words">{name}</span>
                <span className="shrink-0">
                  {t(
                    request.answer!.prices[id] === undefined
                      ? "nicht angeboten"
                      : `${formatCents(request.answer!.prices[id])} je ${UNITS[unit]}`
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-gray-600">
            {t(
              `Stand ${formatDay(request.answer.asOf)}${request.answer.note ? `. ${request.answer.note}` : ""}`
            )}
          </p>
        </div>
      )}
      <p role="status" className="mt-2 text-sm text-green-800 empty:hidden">
        {t(note)}
      </p>
      {part !== "named" && (
        <ProblemText className="mt-2">{t(problem)}</ProblemText>
      )}

      {part === "named" && (
        <div className="mt-3">
          <Question
            confirm={t("Trotzdem freigeben")}
            isBusy={isBusy}
            onConfirm={() => void release(true)}
            onCancel={() => setPart(null)}
          >
            {t(problem)}
          </Question>
        </div>
      )}
      {part === "delete" && (
        <div className="mt-3">
          <Question
            confirm={t("Löschen")}
            variant="danger"
            isBusy={isBusy}
            onConfirm={async () => {
              const result = await remove(key);
              if ("error" in result) {
                setProblem(problemOf(result.error).message);
                setPart(null);
              }
            }}
            onCancel={() => setPart(null)}
          >
            {t(`Die Anfrage an ${request.partnerName} löschen?`)}
          </Question>
        </div>
      )}
      {part === "edit" && (
        <RequestDraftForm
          submitId={submitId}
          request={request}
          place={place}
          onClose={() => setPart(null)}
        />
      )}
      {part === "answer" && (
        <RequestAnswerForm
          request={request}
          isBusy={isBusy}
          problem={t(problem)}
          onClose={() => setPart(null)}
          onSave={async (answer) => {
            setProblem(null);
            const result = await run({ ...key, action: "answer", ...answer });
            if ("error" in result) {
              setProblem(problemOf(result.error).message);
              return;
            }
            const count = result.data!.pricesEntered ?? 0;
            setNote(
              count === 1
                ? "1 Einkaufspreis ist unter „Partner & Preise“ eingetragen."
                : `${count} Einkaufspreise sind unter „Partner & Preise“ eingetragen.`
            );
            setPart(null);
          }}
        />
      )}

      {part === null && (
        <>
          {status === "draft" && (
            <details className="mt-1 text-sm">
              <summary className="cursor-pointer py-2 font-medium text-cyan-700">
                {t("Text ansehen")}
              </summary>
              <p className="whitespace-pre-line break-words rounded-lg bg-gray-50 p-3 text-gray-900">
                <strong>{request.text.subject}</strong>
                {"\n\n"}
                {requestAsText(request)}
              </p>
            </details>
          )}
          {status === "released" && !byMail && (
            <p className="mt-2 whitespace-pre-line break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">
              {requestAsText(request)}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {status === "draft" && canRelease && (
              <ActionButton
                icon={byMail ? Send : undefined}
                isBusy={running.isLoading}
                onClick={() => void release(false)}
              >
                {t(byMail ? "Freigeben und senden" : "Freigeben")}
              </ActionButton>
            )}
            {status === "draft" && canManageOffers && (
              <ActionButton
                variant="quiet"
                disabled={isBusy}
                onClick={() => setPart("edit")}
              >
                {t("Text ändern")}
              </ActionButton>
            )}
            {status === "released" && byMail && canRelease && (
              <ActionButton
                icon={Send}
                isBusy={running.isLoading}
                onClick={() => void act({ action: "send" })}
              >
                {t("Noch einmal senden")}
              </ActionButton>
            )}
            {status === "released" && !byMail && (
              <>
                <CopyButton text={requestAsText(request)}>
                  {t("Text kopieren")}
                </CopyButton>
                {request.link && (
                  <a
                    href={webHref(request.link)}
                    target="_blank"
                    rel="noreferrer"
                    className={`${linkClasses} inline-flex items-center gap-1.5 text-sm`}
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    {t("Zum Portal")}
                  </a>
                )}
                {request.phone && (
                  <a
                    href={`tel:${request.phone.replace(/[^\d+]/g, "")}`}
                    className={`${linkClasses} text-sm`}
                  >
                    {request.phone}
                  </a>
                )}
                {canRelease && (
                  <ActionButton
                    isBusy={running.isLoading}
                    onClick={() => void act({ action: "markSent" })}
                  >
                    {t("Als angefragt eintragen")}
                  </ActionButton>
                )}
              </>
            )}
            {(status === "sent" || status === "answered") &&
              canManageOffers && (
                <ActionButton
                  variant={status === "sent" ? "secondary" : "quiet"}
                  disabled={isBusy}
                  onClick={() => setPart("answer")}
                >
                  {t(
                    status === "sent" ? "Antwort eintragen" : "Antwort ändern"
                  )}
                </ActionButton>
              )}
            {(status === "draft" || status === "released") &&
              canManageOffers && (
                <ActionButton
                  variant="quiet"
                  icon={Trash2}
                  disabled={isBusy}
                  onClick={() => setPart("delete")}
                >
                  {t("Löschen")}
                </ActionButton>
              )}
          </div>
        </>
      )}
    </section>
  );
};

const RequestDraftForm = ({
  submitId,
  request,
  place,
  onClose,
}: {
  submitId: string;
  request: MaterialRequest;
  place: string;
  onClose: () => void;
}) => {
  const t = useT();
  const [text, setText] = useState(request.text);
  const [lines, setLines] = useState(() =>
    request.lines.map((line) => ({
      ...line,
      quantity: numberText(line.quantity),
    }))
  );
  const [problem, setProblem] = useState<Problem | null>(null);
  const [save, { isLoading }] = useSaveMaterialRequestMutation();
  const errors = problem?.fields ?? {};

  const submit = async () => {
    const parsed = parseRequestDraft({ lines, text });
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save({
      submitId,
      requestId: request._id,
      revision: request.revision,
      lines,
      text,
    });
    if ("error" in result) setProblem(problemOf(result.error));
    else onClose();
  };

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:p-4">
      <TextField
        label={t("Betreff")}
        value={text.subject}
        maxLength={REQUEST_LIMITS.subject}
        error={t(errors.subject)}
        onChange={(subject) => setText({ ...text, subject })}
      />
      <TextField
        label={t("Vor der Liste")}
        rows={3}
        value={text.intro}
        maxLength={REQUEST_LIMITS.text}
        error={t(errors.intro)}
        onChange={(intro) => setText({ ...text, intro })}
      />
      <ul className="flex flex-col gap-3">
        {lines.map((line, index) => {
          const change = (next: Partial<typeof line>) =>
            setLines(
              lines.map((entry) =>
                entry.id === line.id ? { ...entry, ...next } : entry
              )
            );
          return (
            <li key={line.id} className="flex flex-wrap items-start gap-2">
              <TextField
                label={t(`Zeile ${index + 1}`)}
                hideLabel
                className="flex-1 basis-48"
                value={line.name}
                error={t(errors[`lines.${index}.name`])}
                onChange={(name) => change({ name })}
              />
              <TextField
                label={t(`Menge in Zeile ${index + 1}`)}
                hideLabel
                numeric
                unit={t(UNITS[line.unit])}
                className="w-32"
                value={line.quantity}
                error={t(errors[`lines.${index}.quantity`])}
                onChange={(quantity) => change({ quantity })}
              />
              <ActionButton
                variant="quiet"
                icon={Trash2}
                disabled={lines.length === 1}
                onClick={() =>
                  setLines(lines.filter(({ id }) => id !== line.id))
                }
              >
                <span className="sr-only">{t(`${line.name} entfernen`)}</span>
              </ActionButton>
            </li>
          );
        })}
      </ul>
      <TextField
        label={t("Nach der Liste")}
        rows={3}
        value={text.outro}
        maxLength={REQUEST_LIMITS.text}
        error={t(errors.outro)}
        onChange={(outro) => setText({ ...text, outro })}
      />
      <CheckField
        label={t("Lieferort dazuschreiben")}
        help={t(
          "Nur Postleitzahl und Ort. Den Namen des Kunden bitte nirgends."
        )}
        checked={!!text.place}
        onChange={(on) =>
          setText({ ...text, place: on ? place || t("Ort eintragen") : "" })
        }
      />
      {text.place && (
        <TextField
          label={t("Lieferort")}
          value={text.place}
          maxLength={REQUEST_LIMITS.place}
          error={t(errors.place)}
          onChange={(value) => setText({ ...text, place: value })}
        />
      )}
      <ProblemText>{t(problem?.message)}</ProblemText>
      <div className="flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          {t("Speichern")}
        </ActionButton>
        <ActionButton variant="quiet" disabled={isLoading} onClick={onClose}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

const RequestAnswerForm = ({
  request,
  isBusy,
  problem,
  onSave,
  onClose,
}: {
  request: MaterialRequest;
  isBusy: boolean;
  problem: string | null;
  onSave: (answer: {
    asOf: string;
    note: string;
    prices: Record<string, string>;
  }) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(request.answer?.prices ?? {}).map(([id, cents]) => [
        id,
        centsToInput(cents),
      ])
    )
  );
  const [asOf, setAsOf] = useState(request.answer?.asOf ?? todayInVienna());
  const [note, setNote] = useState(request.answer?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () => {
    const parsed = parseRequestAnswer({ asOf, note, prices }, request.lines);
    setErrors("errors" in parsed ? parsed.errors : {});
    if ("value" in parsed) onSave({ asOf, note, prices });
  };

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:p-4">
      <p className="text-sm text-gray-600">
        {t(
          "Nettopreis je Einheit. Was der Händler nicht hat, bleibt leer. Die Preise kommen als Einkaufspreise zu „Partner & Preise“."
        )}
      </p>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {request.lines.map(({ id, name, unit }) => (
          <TextField
            key={id}
            label={name}
            numeric
            unit={t(`€ je ${UNITS[unit]}`)}
            value={prices[id] ?? ""}
            error={t(errors[`prices.${id}`])}
            onChange={(value) => setPrices({ ...prices, [id]: value })}
          />
        ))}
        <TextField
          label={t("Antwort vom")}
          type="date"
          value={asOf}
          error={t(errors.asOf)}
          onChange={setAsOf}
        />
        <TextField
          label={t("Notiz, z. B. Lieferzeit")}
          value={note}
          maxLength={REQUEST_LIMITS.note}
          error={t(errors.note)}
          onChange={setNote}
        />
      </div>
      <ProblemText>{t(errors.prices) ?? problem}</ProblemText>
      <div className="flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isBusy} onClick={submit}>
          {t("Antwort speichern")}
        </ActionButton>
        <ActionButton variant="quiet" disabled={isBusy} onClick={onClose}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

export default RequestCard;
