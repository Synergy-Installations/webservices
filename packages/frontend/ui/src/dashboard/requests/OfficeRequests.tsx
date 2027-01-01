"use client";

import {
  CalendarClock,
  Check,
  ChevronDown,
  Inbox,
  Plus,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type RequestChange,
  useChangeRequestMutation,
  useGetRequestsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/requests";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  answerWords,
  isOpen,
  REQUEST_KINDS,
  REQUEST_LIMITS,
  REQUEST_STATES,
  REQUEST_STEPS,
  REQUEST_TO,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import type { OfficeRequest } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import {
  ActionButton,
  type MenuAction,
  MoreMenu,
  ProblemText,
  Question,
  TextField,
} from "../offers/fields";
import { answerText } from "../orders/answerText";
import { Card } from "../shared/page/Card";
import { focusRing } from "../shared/page/classes";
import { StatusBadge, type StatusTone } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";
import { AskForDialog } from "./AskForDialog";
import { RequestFiles } from "./RequestFiles";

type Asking = "again" | "deadline" | "withdraw" | null;

const TONES: Record<OfficeRequest["state"], StatusTone> = {
  open: "neutral",
  again: "warning",
  answered: "info",
  accepted: "success",
  withdrawn: "neutral",
};

const FAILED =
  "Das hat nicht geklappt. Ihre Eingaben stehen noch da, bitte gleich noch einmal versuchen.";

const Item = ({
  submitId,
  request,
  mayManage,
  isWanted,
}: {
  submitId: string;
  request: OfficeRequest;
  mayManage: boolean;
  isWanted: boolean;
}) => {
  const t = useT();
  const [change, { isLoading }] = useChangeRequestMutation();
  const [isShown, setIsShown] = useState(isWanted);
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const element = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isWanted) element.current?.scrollIntoView({ block: "center" });
  }, [isWanted]);
  const { _id: requestId, state, answer } = request;
  const open = isOpen(state);

  const run = async (next: RequestChange, said = "") => {
    setProblem(null);
    setDone("");
    const result = await change({
      submitId,
      requestId,
      revision: request.revision,
      change: next,
    });
    if ("error" in result) setProblem(answerText(result.error, FAILED));
    else {
      setAsking(null);
      setReason("");
      setDone(said);
    }
  };
  const ask = (next: Asking) => {
    setProblem(null);
    setDueDate(
      request.dueDate && request.dueDate >= todayInVienna()
        ? request.dueDate
        : ""
    );
    setAsking(next);
  };
  const more: (MenuAction | false)[] = [
    open && {
      label: t("Jetzt erinnern"),
      icon: RotateCcw,
      onClick: () =>
        void run({ action: "remind" }, "Erinnerung ist unterwegs."),
    },
    open && {
      label: t("Frist ändern"),
      icon: CalendarClock,
      onClick: () => ask("deadline"),
    },
    state === "accepted" && {
      label: t("Noch einmal anfordern"),
      icon: Undo2,
      onClick: () => ask("again"),
    },
    (open || state === "answered") && {
      label: t("Zurückziehen"),
      isDanger: true,
      onClick: () => ask("withdraw"),
    },
  ];

  return (
    <li ref={element} className="scroll-mt-24 py-1">
      <button
        type="button"
        aria-expanded={isShown}
        onClick={() => setIsShown(!isShown)}
        className={`flex min-h-[52px] w-full items-center gap-3 rounded-lg py-2 text-left ${focusRing}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium text-gray-900">
            {request.title}
          </span>
          <span className="mt-0.5 block text-sm text-gray-600">
            {[
              request.toName || t(REQUEST_TO[request.to]),
              ...(open
                ? [
                    request.dueDate
                      ? t(`bis ${formatDay(request.dueDate)}`)
                      : t(`seit ${formatDay(request.askedOn)}`),
                  ]
                : []),
              ...(open && !request.isRequired ? [t("freiwillig")] : []),
            ].join(" · ")}
          </span>
        </span>
        <StatusBadge tone={request.isLate ? "warning" : TONES[state]}>
          {t(request.isLate ? "Überfällig" : REQUEST_STATES[state])}
        </StatusBadge>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-gray-400 ${isShown ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {isShown && (
        <div className="space-y-3 pb-3">
          {request.hint && (
            <p className="whitespace-pre-line break-words text-sm text-gray-700">
              {request.hint}
            </p>
          )}
          {request.isGivenUp && (
            <p className="text-sm text-amber-900">
              {t("Trotz Erinnerungen kam keine Antwort. Bitte nachfragen.")}
            </p>
          )}
          {state === "again" && request.reason && (
            <p className="whitespace-pre-line break-words text-sm text-gray-900">
              {t(`Nochmal nötig: ${request.reason}`)}
            </p>
          )}
          {answer?.text && (
            <p className="whitespace-pre-line break-words text-gray-900">
              {answerWords(request, answer.text)}
            </p>
          )}
          {answer && (
            <RequestFiles
              submitId={submitId}
              requestId={requestId}
              files={answer.files}
            />
          )}
          {asking === "again" && (
            <Question
              confirm={t("Noch einmal anfordern")}
              isBusy={isLoading}
              onCancel={() => setAsking(null)}
              onConfirm={() =>
                void run({
                  action: "again",
                  reason,
                  dueDate: dueDate || null,
                })
              }
            >
              <TextField
                label={t("Warum? Das liest, wer es noch einmal abgibt.")}
                placeholder={t("z. B. Die Nummer ist leider nicht lesbar.")}
                rows={2}
                maxLength={REQUEST_LIMITS.reason}
                value={reason}
                onChange={setReason}
              />
              <TextField
                label={t("Bis wann? (freiwillig)")}
                type="date"
                className="mt-3 max-w-xs"
                value={dueDate}
                onChange={setDueDate}
              />
            </Question>
          )}
          {asking === "deadline" && (
            <Question
              confirm={t("Speichern")}
              isBusy={isLoading}
              onCancel={() => setAsking(null)}
              onConfirm={() =>
                void run({ action: "deadline", dueDate: dueDate || null })
              }
            >
              <TextField
                label={t("Bis wann? (freiwillig)")}
                type="date"
                className="max-w-xs"
                value={dueDate}
                onChange={setDueDate}
              />
            </Question>
          )}
          {asking === "withdraw" && (
            <Question
              confirm={t("Zurückziehen")}
              variant="danger"
              isBusy={isLoading}
              onCancel={() => setAsking(null)}
              onConfirm={() => void run({ action: "withdraw" })}
            >
              {t(
                answer
                  ? "Nicht mehr nötig? Was schon abgegeben wurde, bleibt im Ordner."
                  : "Nicht mehr nötig? Es verschwindet dann bei der Person, die es abgeben soll."
              )}
            </Question>
          )}
          <ProblemText>{problem && t(problem)}</ProblemText>
          <p role="status" className="text-sm text-green-800 empty:hidden">
            {done && t(done)}
          </p>
          {mayManage && !asking && (
            <div className="flex flex-wrap items-center gap-2">
              {state === "answered" && (
                <>
                  <ActionButton
                    variant="primary"
                    icon={Check}
                    isBusy={isLoading}
                    onClick={() => void run({ action: "accept" })}
                  >
                    {t("Passt")}
                  </ActionButton>
                  <ActionButton
                    disabled={isLoading}
                    onClick={() => ask("again")}
                  >
                    {t("Noch einmal anfordern")}
                  </ActionButton>
                </>
              )}
              <MoreMenu
                about={request.title}
                actions={more}
                disabled={isLoading}
              />
            </div>
          )}
          <details>
            <summary className="flex min-h-[44px] cursor-pointer items-center text-sm text-gray-600">
              {t(`${t(REQUEST_KINDS[request.kind])}, Verlauf`)}
            </summary>
            <ul className="space-y-1 text-sm text-gray-700">
              {request.history.map(({ what, at, who, text }, index) => (
                <li key={index} className="break-words">
                  {[
                    formatDay(todayInVienna(new Date(at))),
                    t(REQUEST_STEPS[what]),
                    ...(who ? [who] : []),
                    ...(text ? [answerWords(request, text)] : []),
                  ].join(" · ")}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </li>
  );
};

/**
 * „3 von 5 da“: what the project still waits for, for the office. Nothing
 * at all where nobody may ask and nobody has.
 */
export const OfficeRequests = ({
  submitId,
  className = "",
}: {
  submitId: string;
  className?: string;
}) => {
  const t = useT();
  const query = useGetRequestsQuery(submitId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const wanted = useSearchParams()?.get("anforderung") ?? null;
  const [isAsking, setIsAsking] = useState(false);
  const [showsAll, setShowsAll] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  const data = query.data?.data;
  if (!data?.isOffice || (!data.mayManage && !data.requests.length)) {
    return query.isError ? (
      <Card title={t("Fehlende Unterlagen")} icon={Inbox} className={className}>
        <ActionButton onClick={() => query.refetch()}>
          {t("Noch einmal versuchen")}
        </ActionButton>
      </Card>
    ) : null;
  }
  const { requests, count, mayManage } = data;
  const active = requests.filter(
    ({ state }) => isOpen(state) || state === "answered"
  );
  const isAllShown =
    showsAll ||
    (!!wanted &&
      requests.some(({ _id }) => _id === wanted) &&
      !active.some(({ _id }) => _id === wanted));
  const shown = isAllShown ? requests : active;
  const rest = requests.length - active.length;
  return (
    <Card
      title={t("Fehlende Unterlagen")}
      icon={Inbox}
      className={className}
      action={
        count.all > 0 && (
          <span className="inline-block py-3 text-sm font-medium text-gray-700">
            {t(`${count.there} von ${count.all} da`)}
          </span>
        )
      }
    >
      {shown.length > 0 && (
        <ul className="divide-y divide-gray-100">
          {shown.map((request) => (
            <Item
              key={request._id}
              submitId={submitId}
              request={request}
              mayManage={mayManage}
              isWanted={request._id === wanted}
            />
          ))}
        </ul>
      )}
      {!active.length && (
        <p className="text-sm text-gray-700">
          {t(
            count.all
              ? "Es ist alles da."
              : "Fotos, Dokumente und Antworten, die noch gebraucht werden."
          )}
        </p>
      )}
      <p role="status" className="mt-2 text-sm text-gray-700 empty:hidden">
        {told && t(told)}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {mayManage && (
          <ActionButton
            icon={Plus}
            tourPlace="ask-for"
            onClick={() => {
              setTold(null);
              setIsAsking(true);
            }}
          >
            {t("Etwas anfordern")}
          </ActionButton>
        )}
        {rest > 0 && !isAllShown && (
          <ActionButton variant="quiet" onClick={() => setShowsAll(true)}>
            {t(`Erledigtes zeigen (${rest})`)}
          </ActionButton>
        )}
      </div>
      {isAsking && (
        <AskForDialog
          submitId={submitId}
          daysToAnswer={data.daysToAnswer}
          mayReserve={data.mayReserve}
          onClose={() => setIsAsking(false)}
          onAsked={({ people, unheard, failed }) => {
            setIsAsking(false);
            setTold(
              !people
                ? "Angefordert. Es gibt noch niemanden, dem wir es mitteilen können."
                : failed
                  ? "Angefordert. Eine E-Mail kam nicht an, bitte selbst Bescheid geben."
                  : unheard
                    ? "Angefordert und mitgeteilt. Für einen Teil gibt es noch niemanden, zum Beispiel noch kein Montageteam."
                    : "Angefordert und mitgeteilt."
            );
          }}
        />
      )}
    </Card>
  );
};

export default OfficeRequests;
