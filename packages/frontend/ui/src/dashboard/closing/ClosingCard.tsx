import { CheckCircle2, CircleAlert, Flag } from "lucide-react";
import { useState } from "react";
import {
  ClosingView,
  useChangeClosingMutation,
} from "@com.synergy/frontend-backend-dashboard/api/closing";
import { CLOSING_LIMITS } from "@com.synergy/frontend-backend-dashboard/closing/closing";
import { eachOf } from "@com.synergy/frontend-backend-dashboard/language/translate";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  ProblemText,
  Question,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";

const dayOf = (at: Date | string): string =>
  formatDay(todayInVienna(new Date(at)));

/** What is still missing, and the button that closes the project. */
export const ClosingCard = ({
  submitId,
  closing,
}: {
  submitId: string;
  closing: ClosingView;
}) => {
  const t = useT();
  const { checks, entries, isClosed, mayManage, revision } = closing;
  const [change, { isLoading, error, reset }] = useChangeClosingMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [reason, setReason] = useState("");
  const missing = checks.filter((check) => !check.isDone);
  const last = entries[entries.length - 1];

  const run = async () => {
    const result = await change({
      submitId,
      action: isClosed ? "reopen" : "close",
      revision,
      reason,
    });
    if ("error" in result) return;
    setIsAsking(false);
    setReason("");
  };
  const ask = () => {
    reset();
    setIsAsking(true);
  };

  return (
    <Card
      title={t("Projekt abschließen")}
      icon={Flag}
      highlight={!isClosed}
      action={
        <StatusBadge tone={isClosed ? "success" : "neutral"}>
          {t(isClosed ? "Abgeschlossen" : "Offen")}
        </StatusBadge>
      }
    >
      <ul className="divide-y divide-gray-100">
        {checks.map((check) => (
          <li
            key={check.key}
            className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-0.5 py-2"
          >
            {check.isDone ? (
              <CheckCircle2
                className="h-5 w-5 shrink-0 text-green-700"
                aria-hidden="true"
              />
            ) : (
              <CircleAlert
                className="h-5 w-5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
            )}
            <span className="min-w-0 flex-1 text-gray-900">
              <span className="font-medium">{t(check.label)}</span>
              <span className="block text-sm text-gray-600">
                {eachOf(check.text, t)}
              </span>
            </span>
            {!check.isDone && (
              <Link
                href={`/dashboard/submits/${submitId}${check.path}`}
                className={`inline-flex min-h-[44px] items-center text-sm ${linkClasses}`}
              >
                {t("Ansehen")}
                <span className="sr-only">: {t(check.label)}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
      {!checks.length && (
        <p className="text-sm text-gray-600">
          {t("Es ist nichts eingeschaltet, was hier geprüft werden könnte.")}
        </p>
      )}

      {last && (
        <p className="mt-3 break-words text-sm text-gray-600">
          {t(
            `${last.action === "close" ? "Abgeschlossen" : "Wieder geöffnet"} am ${dayOf(last.at)} von ${last.byName}${last.reason ? `: ${last.reason}` : ""}`
          )}
          {last.missing.length > 0 && (
            <span className="block">
              {t(
                `Offen war: ${last.missing
                  .map((words) =>
                    // „Zusatzleistungen: 2 ohne Preis, 1 noch nicht geprüft“
                    words
                      .split(": ")
                      .map((part) => eachOf(part, t))
                      .join(": ")
                  )
                  .join("; ")}`
              )}
            </span>
          )}
        </p>
      )}

      {mayManage && (
        <div className="mt-4">
          {isAsking ? (
            <Question
              confirm={t(isClosed ? "Wieder öffnen" : "Abschließen")}
              isBusy={isLoading}
              onConfirm={run}
              onCancel={() => setIsAsking(false)}
            >
              <p>
                {t(
                  isClosed
                    ? "Projekt wieder öffnen? Danach lässt sich alles wieder ändern."
                    : missing.length
                      ? `Es fehlt noch etwas: ${missing.map(({ label }) => t(label)).join(", ")}. Trotzdem abschließen?`
                      : "Alles da. Projekt abschließen?"
                )}
              </p>
              <TextField
                className="mt-3"
                label={t(
                  !isClosed && missing.length
                    ? "Grund"
                    : "Notiz (muss nicht sein)"
                )}
                value={reason}
                maxLength={CLOSING_LIMITS.reason}
                onChange={setReason}
              />
              <ProblemText className="mt-2">
                {t(error && problemOf(error).message)}
              </ProblemText>
            </Question>
          ) : (
            <ActionButton
              variant={isClosed ? "secondary" : "primary"}
              className="max-sm:w-full"
              onClick={ask}
            >
              {t(isClosed ? "Wieder öffnen" : "Projekt abschließen")}
            </ActionButton>
          )}
        </div>
      )}
    </Card>
  );
};

export default ClosingCard;
