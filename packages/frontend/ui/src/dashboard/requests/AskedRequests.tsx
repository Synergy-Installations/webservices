"use client";

import { Check, ChevronDown, ListTodo } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useGetRequestsQuery } from "@com.synergy/frontend-backend-dashboard/api/requests";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  answerWords,
  isOpen,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import type { AskedRequest } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import { ActionButton, QueryState } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { focusRing } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";
import { AnswerForm } from "./AnswerForm";
import { RequestFiles } from "./RequestFiles";

const State = ({ request }: { request: AskedRequest }) => {
  const t = useT();
  const { state, dueDate, isLate, isRequired } = request;
  if (state === "accepted") {
    return <StatusBadge tone="success">{t("Passt, danke")}</StatusBadge>;
  }
  if (state === "answered") {
    return <StatusBadge tone="info">{t("Abgegeben")}</StatusBadge>;
  }
  const until = dueDate && t(`bis ${formatDay(dueDate)}`);
  return (
    <span className={isLate ? "text-amber-900" : "text-gray-600"}>
      {state === "again" && (
        <span className="font-medium text-amber-900">
          {t("Bitte noch einmal")}
          {until && " · "}
        </span>
      )}
      {until}
      {!isRequired && (
        <>
          {(until || state === "again") && " · "}
          {t("freiwillig")}
        </>
      )}
    </span>
  );
};

const Item = ({
  submitId,
  request,
  hasPhotoCheck,
  isStart,
  isWanted,
}: {
  submitId: string;
  request: AskedRequest;
  hasPhotoCheck: boolean;
  isStart: boolean;
  isWanted: boolean;
}) => {
  const t = useT();
  const open = isOpen(request.state);
  const [isShown, setIsShown] = useState(isStart || isWanted);
  const [isChanging, setIsChanging] = useState(false);
  const element = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isWanted) element.current?.scrollIntoView({ block: "center" });
  }, [isWanted]);
  const { _id: id, answer } = request;
  const mayReplace = request.mayAnswer && !open;
  return (
    <li ref={element} className="scroll-mt-24 py-1">
      <button
        type="button"
        aria-expanded={isShown}
        onClick={() => setIsShown(!isShown)}
        className={`flex min-h-[52px] w-full items-center gap-3 rounded-lg py-2 text-left ${focusRing}`}
      >
        {!open && (
          <Check
            className="h-5 w-5 shrink-0 text-green-700"
            aria-hidden="true"
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium text-gray-900">
            {request.title}
          </span>
          <span className="mt-0.5 block text-sm">
            <State request={request} />
          </span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-gray-400 ${isShown ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {isShown && (
        <div className="space-y-3 pb-3">
          {request.state === "again" && request.reason && (
            <p className="whitespace-pre-line break-words rounded-lg bg-amber-50 p-3 text-sm text-gray-900">
              {request.reason}
            </p>
          )}
          {(open || isChanging) && request.hint && (
            <p className="whitespace-pre-line break-words text-sm text-gray-700">
              {request.hint}
            </p>
          )}
          {(open || isChanging) && request.hasPicture && (
            <figure>
              {/* Behind the login, so Next cannot make it smaller. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/dashboard/submits/${submitId}/requests/${id}/picture`}
                alt={t(`Beispiel für „${request.title}“`)}
                className="max-h-56 rounded-lg border border-gray-200 object-contain"
              />
              <figcaption className="mt-1 text-sm text-gray-600">
                {t("So sieht ein gutes Foto aus.")}
              </figcaption>
            </figure>
          )}
          {request.mayAnswer && (open || isChanging) ? (
            <AnswerForm
              submitId={submitId}
              request={request}
              hasPhotoCheck={hasPhotoCheck}
              onDone={() => {
                setIsChanging(false);
                setIsShown(false);
              }}
            />
          ) : answer ? (
            <>
              {answer.text && (
                <p className="whitespace-pre-line break-words text-gray-900">
                  {answerWords(request, answer.text)}
                </p>
              )}
              <RequestFiles
                submitId={submitId}
                requestId={id}
                files={answer.files}
              />
              {mayReplace && (
                <ActionButton onClick={() => setIsChanging(true)}>
                  {t("Ändern")}
                </ActionButton>
              )}
            </>
          ) : (
            request.isByOthers && (
              <p className="text-sm text-gray-700">
                {t("Das hat schon jemand anderer abgegeben.")}
              </p>
            )
          )}
        </div>
      )}
    </li>
  );
};

/**
 * „Das brauchen wir von Ihnen“: everything this person was asked for, ready
 * to be handed over. Nothing at all without any.
 */
export const AskedRequests = ({
  submitId,
  isPreview = false,
  className = "",
  children,
}: {
  submitId: string;
  /** The office looks at what the customer sees. */
  isPreview?: boolean;
  className?: string;
  /** What else is waited for, above it: an offer, a message. */
  children?: React.ReactNode;
}) => {
  const t = useT();
  const query = useGetRequestsQuery(submitId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const wanted = useSearchParams()?.get("anforderung") ?? null;
  const [showsDone, setShowsDone] = useState(false);
  const data = query.data?.data;
  const title = t("Das brauchen wir von Ihnen");
  if (!data) {
    return children || query.isError ? (
      <Card title={title} icon={ListTodo} className={className}>
        {children}
        <QueryState
          query={query}
          failed={t("Was noch fehlt, konnte nicht geladen werden.")}
        />
      </Card>
    ) : null;
  }
  const requests: AskedRequest[] = data.isOffice
    ? data.requests.filter(({ mayAnswer, to, state }) =>
        isPreview ? to === "customer" && state !== "withdrawn" : mayAnswer
      )
    : data.requests;
  const open = requests.filter(({ state }) => isOpen(state));
  const done = requests.filter(({ state }) => !isOpen(state));
  if (!requests.length && !children) return null;
  const isDoneShown = showsDone || done.some(({ _id }) => _id === wanted);
  const list = (entries: AskedRequest[]) => (
    <ul className="divide-y divide-gray-100">
      {entries.map((request) => (
        <Item
          key={`${request._id}:${request.state}`}
          submitId={submitId}
          request={request}
          hasPhotoCheck={data.hasPhotoCheck}
          isStart={open.length === 1 && request._id === open[0]._id}
          isWanted={request._id === wanted}
        />
      ))}
    </ul>
  );
  return (
    <Card
      title={title}
      icon={ListTodo}
      highlight={open.length > 0 || !!children}
      className={className}
    >
      {children}
      {open.length > 0
        ? list(open)
        : !children && (
            <p role="status" className="text-gray-700">
              {t(
                "Alles da, danke. Wir melden uns, wenn wir noch etwas brauchen."
              )}
            </p>
          )}
      {done.length > 0 &&
        (isDoneShown ? (
          <div
            className={
              open.length ? "mt-3 border-t border-gray-200 pt-3" : "mt-2"
            }
          >
            {open.length > 0 && (
              <h3 className="text-sm font-semibold text-gray-700">
                {t("Schon abgegeben")}
              </h3>
            )}
            {list(done)}
          </div>
        ) : (
          <ActionButton
            variant="flush"
            className="mt-1"
            onClick={() => setShowsDone(true)}
          >
            {t(`Schon abgegeben (${done.length})`)}
          </ActionButton>
        ))}
    </Card>
  );
};

export default AskedRequests;
