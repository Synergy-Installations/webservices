"use client";

import { Plus, Send } from "lucide-react";
import { useId, useState } from "react";
import {
  useAskForMutation,
  useGetRequestSuggestionsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/requests";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  parseRequests,
  proposedDeadline,
  REQUEST_KINDS,
  REQUEST_LIMITS,
  REQUEST_TO,
  type RequestTo,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import type { ToldCount } from "@com.synergy/frontend-backend-dashboard/requests/requestNotices";
import { requestWords } from "@com.synergy/frontend-backend-dashboard/requests/requestWords";
import type { RequestSuggestion } from "@com.synergy/frontend-backend-dashboard/requests/suggestions";
import { SidePanel } from "../calendar/SidePanel";
import {
  ActionButton,
  CheckField,
  ProblemText,
  QueryState,
  TextField,
} from "../offers/fields";
import { answerText } from "../orders/answerText";
import { useT } from "../shared/language/useT";
import { emptyRequest, type OwnRequest, requestsToAsk } from "./askDraft";
import { OwnRequestFields } from "./OwnRequestFields";

/** Who can have what a service needs, in the order it is asked for. */
const FROM = [
  { to: "customer", name: "Das fehlt noch vom Kunden" },
  { to: "crew", name: "Vom Montageteam, meist nach der Montage" },
] as const;

/**
 * „Etwas anfordern“: what the services still need with one click each, and
 * anything else by hand. The text stands below before it goes out.
 */
export const AskForDialog = ({
  submitId,
  daysToAnswer,
  mayReserve,
  onClose,
  onAsked,
}: {
  submitId: string;
  daysToAnswer: number;
  mayReserve: boolean;
  onClose: () => void;
  onAsked: (told: ToldCount) => void;
}) => {
  const t = useT();
  const clientId = useId().replace(/\W/g, "");
  const [start] = useState(() => `${Date.now().toString(36)}-${clientId}`);
  const query = useGetRequestSuggestionsQuery(submitId, {
    refetchOnMountOrArgChange: true,
  });
  const [ask, { isLoading }] = useAskForMutation();
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState<OwnRequest[]>([]);
  const [count, setCount] = useState(0);
  const [dueDate, setDueDate] = useState(
    () => proposedDeadline(todayInVienna(), daysToAnswer) ?? ""
  );
  const [problem, setProblem] = useState<string | null>(null);

  const suggestions = query.data?.data.suggestions ?? [];
  const missing = suggestions.filter(({ known }) => !known);
  const known = suggestions.filter((entry) => entry.known);
  const requests = requestsToAsk({
    suggestions,
    picked,
    own,
    dueDate,
    clientId: start,
  });
  // Each side gets a mail of its own, with only what is asked of them.
  const mails = (Object.keys(REQUEST_TO) as RequestTo[]).flatMap((to) => {
    const asked = requests.filter(
      (request) => request.to === to && request.title?.trim()
    );
    return asked.length
      ? [
          {
            to,
            ...requestWords(
              asked.map(({ title, hint, isRequired }) => ({
                title: title!.trim(),
                hint: hint?.trim() ?? "",
                dueDate: dueDate || null,
                isRequired,
              })),
              "asked"
            ),
          },
        ]
      : [];
  });
  const pickAll = (group: readonly RequestSuggestion[]) =>
    setPicked(
      Array.from(
        new Set([
          ...picked,
          ...group.slice(0, REQUEST_LIMITS.atOnce).map(({ key }) => key),
        ])
      )
    );
  const addOwn = () => {
    setOwn([...own, emptyRequest(`${start}-o${count}`)]);
    setCount(count + 1);
  };

  const submit = async () => {
    const parsed = parseRequests(requests, todayInVienna());
    if ("error" in parsed) {
      setProblem(parsed.error);
      return;
    }
    setProblem(null);
    const result = await ask({ submitId, requests });
    if ("error" in result) {
      setProblem(
        answerText(
          result.error,
          "Das hat nicht geklappt. Ihre Eingaben stehen noch da, bitte gleich noch einmal versuchen."
        )
      );
      return;
    }
    const data = result.data?.data;
    onAsked(
      (data?.isOffice && data.told) || {
        people: 0,
        unheard: 0,
        mails: 0,
        failed: 0,
      }
    );
  };

  const choice = ({ key, request, services, known }: RequestSuggestion) => (
    <li key={key}>
      <CheckField
        label={request.title}
        help={[
          t(REQUEST_KINDS[request.kind]),
          ...(known && request.to !== "customer"
            ? [t(REQUEST_TO[request.to])]
            : []),
          ...(known ? [t(`schon im Fragebogen: ${known}`)] : []),
          ...(services.length > 1 ? [services.join(", ")] : []),
        ].join(" · ")}
        checked={picked.includes(key)}
        disabled={isLoading}
        onChange={(isOn) =>
          setPicked(
            isOn ? [...picked, key] : picked.filter((other) => other !== key)
          )
        }
      />
    </li>
  );

  return (
    <SidePanel title={t("Etwas anfordern")} onClose={onClose} wide>
      <div className="space-y-5">
        {!query.data ? (
          <QueryState
            query={query}
            failed={t("Die Vorschläge konnten nicht geladen werden.")}
          />
        ) : (
          suggestions.length > 0 && (
            <section>
              {FROM.map(({ to, name }) => {
                const group = missing.filter(
                  ({ request }) => request.to === to
                );
                return (
                  group.length > 0 && (
                    <div key={to} className="mb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-gray-900">
                          {t(name)}
                        </h3>
                        {group.length > 1 && (
                          <ActionButton
                            variant="quiet"
                            disabled={isLoading}
                            onClick={() => pickAll(group)}
                          >
                            {t("Alle auswählen")}
                          </ActionButton>
                        )}
                      </div>
                      <ul>{group.map(choice)}</ul>
                    </div>
                  )
                );
              })}
              {known.length > 0 && (
                <details className="mt-2">
                  <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-cyan-800">
                    {t(`Schon bekannt (${known.length})`)}
                  </summary>
                  <ul>{known.map(choice)}</ul>
                </details>
              )}
            </section>
          )
        )}

        <section className="space-y-3">
          {own.map((request, index) => (
            <OwnRequestFields
              key={request.clientId}
              submitId={submitId}
              value={request}
              mayReserve={mayReserve}
              onChange={(next) =>
                setOwn(own.map((other, at) => (at === index ? next : other)))
              }
              onRemove={() => setOwn(own.filter((_, at) => at !== index))}
            />
          ))}
          <ActionButton icon={Plus} disabled={isLoading} onClick={addOwn}>
            {t(own.length ? "Noch etwas" : "Etwas anderes")}
          </ActionButton>
        </section>

        {requests.length > 0 && (
          <>
            <TextField
              label={t("Bis wann? (freiwillig)")}
              type="date"
              className="max-w-xs"
              value={dueDate}
              onChange={setDueDate}
            />
            <section>
              <h3 className="text-sm font-semibold text-gray-900">
                {t("Das wird verschickt")}
              </h3>
              {mails.map(({ to, subject, text }) => (
                <div
                  key={to}
                  className="mt-1 whitespace-pre-line break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900"
                >
                  {(mails.length > 1 || to !== "customer") && (
                    <p className="text-gray-600">
                      {t(`An: ${REQUEST_TO[to]}`)}
                    </p>
                  )}
                  <p className="font-medium">{subject}</p>
                  <p className="mt-2">{text}</p>
                </div>
              ))}
            </section>
          </>
        )}
        <ProblemText>{problem && t(problem)}</ProblemText>
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton
            variant="primary"
            icon={Send}
            isBusy={isLoading}
            disabled={!requests.length}
            onClick={() => void submit()}
          >
            {t(
              requests.length > 1
                ? `Anfordern (${requests.length})`
                : "Anfordern"
            )}
          </ActionButton>
          <ActionButton disabled={isLoading} onClick={onClose}>
            {t("Abbrechen")}
          </ActionButton>
        </div>
      </div>
    </SidePanel>
  );
};

export default AskForDialog;
