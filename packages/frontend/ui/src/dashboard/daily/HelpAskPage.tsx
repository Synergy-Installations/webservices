"use client";

import { useEffect, useState } from "react";
import {
  type HelpRequestsPage,
  useAskForHelpMutation,
  useContinueHelpRequestMutation,
  useGetHelpRequestsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/help";
import {
  HELP_LIMITS,
  HELP_STATES,
  type HelpRequestView,
} from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import { formatUntil } from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  lastPage,
  lastProblem,
} from "@com.synergy/frontend-backend-dashboard/platform/lastProblem";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  CheckField,
  ProblemText,
  QueryState,
  TextField,
} from "../offers/fields";
import { settingsProblem } from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { StatusBadge } from "../shared/page/StatusBadge";
import { HelpReply } from "./help/HelpReply";
import { HELP_TONES } from "./help/helpState";
import { HelpThread } from "./help/HelpThread";
import { useHelp } from "./help/useHelp";

const FAILED =
  "Das hat nicht geklappt. Ihr Text steht noch da, bitte gleich noch einmal versuchen.";
/** Enough to look at something, and it ends by itself. */
const SUPPORT = { days: 3, level: "read" } as const;

/** /dashboard/hilfe/frage: asking SYNERGIE, and what it answered. */
export const HelpAskPage = () => {
  const { canAsk, isLoading } = useHelp();
  const query = useGetHelpRequestsQuery(undefined, { skip: !canAsk });
  const data = query.data?.data;
  return (
    <PageShell
      title="SYNERGIE fragen"
      intro="Etwas geht nicht, oder Sie haben einen Wunsch? Schreiben Sie uns."
      action={
        <Link href="/dashboard/hilfe" className={buttonClasses("quiet")}>
          Zur Hilfe
        </Link>
      }
    >
      {!canAsk && !isLoading ? (
        <EmptyState title="Fragen an SYNERGIE sind hier nicht möglich." />
      ) : !data ? (
        <QueryState
          query={query}
          failed="Ihre Fragen konnten nicht geladen werden."
        />
      ) : (
        <div className="flex max-w-3xl flex-col gap-4">
          <AskForm data={data} />
          {data.requests.map((request) => (
            <OwnRequest key={request.id} request={request} />
          ))}
        </div>
      )}
    </PageShell>
  );
};

const AskForm = ({ data }: { data: HelpRequestsPage }) => {
  const { me } = useAccess();
  const [ask, { isLoading }] = useAskForHelpMutation();
  const [text, setText] = useState("");
  const [withPlace, setWithPlace] = useState(true);
  const [letsIn, setLetsIn] = useState(false);
  const [place, setPlace] = useState({ page: "", problem: "" });
  const [problem, setProblem] = useState<string | null>(null);
  const [isSent, setIsSent] = useState(false);
  // Only the browser knows it, so not while the server draws the page.
  useEffect(() => setPlace({ page: lastPage(), problem: lastProblem() }), []);

  const send = async () => {
    setProblem(null);
    setIsSent(false);
    const result = await ask({
      text,
      page: withPlace ? place.page : "",
      problem: withPlace ? place.problem : "",
      ...(letsIn && data.canLetIn ? { support: SUPPORT } : {}),
    });
    if ("error" in result) {
      setProblem(settingsProblem(result.error, FAILED).message);
      return;
    }
    setText("");
    setLetsIn(false);
    setIsSent(true);
  };

  return (
    <Card title="Neue Frage">
      <div className="flex flex-col gap-3">
        <TextField
          label="Worum geht es?"
          help="Was wollten Sie machen, und was ist passiert?"
          rows={5}
          maxLength={HELP_LIMITS.text}
          value={text}
          onChange={setText}
        />
        <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-900">
          <p className="font-medium">Das geht mit:</p>
          <ul className="mt-1 list-disc ps-5 text-gray-700">
            <li>Ihr Name und Ihre Firma{me && `: ${me.company.name}`}</li>
            {withPlace && place.page && (
              <li className="break-all">
                Die Seite, auf der Sie waren: {place.page}
              </li>
            )}
            {withPlace && place.problem && (
              <li className="break-all">Der letzte Fehler: {place.problem}</li>
            )}
          </ul>
          <p className="mt-2 text-gray-600">
            Nicht mit gehen Projekte, Kunden, Preise oder Nachrichten.
          </p>
          {(place.page || place.problem) && (
            <CheckField
              label="Seite und Fehler mitschicken"
              checked={withPlace}
              onChange={setWithPlace}
            />
          )}
        </div>
        {data.canLetIn && (
          <CheckField
            label="SYNERGIE darf 3 Tage lang hineinschauen"
            help="Nur ansehen, nichts ändern. Jeder Besuch steht in Ihrem Änderungsprotokoll. Beenden können Sie es jederzeit unter „Einstellungen“ → „Zugang für Hilfe“."
            checked={letsIn}
            onChange={setLetsIn}
          />
        )}
        {data.support && (
          <p className="text-sm text-gray-600">
            SYNERGIE hat gerade Zugang, bis {formatUntil(data.support.until)}.
          </p>
        )}
        <ProblemText>{problem}</ProblemText>
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            disabled={!text.trim()}
            onClick={send}
          >
            Frage senden
          </ActionButton>
          <span role="status" className="text-sm text-gray-700">
            {isSent &&
              "Ihre Frage ist da. Die Antwort kommt per E-Mail und steht hier."}
          </span>
        </div>
      </div>
    </Card>
  );
};

const OwnRequest = ({ request }: { request: HelpRequestView }) => {
  const [change] = useContinueHelpRequestMutation();
  const { id, state, entries } = request;
  return (
    <Card
      title={`Frage vom ${formatUntil(entries[0]?.at ?? request.lastAt)}`}
      action={
        <StatusBadge tone={HELP_TONES[state]}>{HELP_STATES[state]}</StatusBadge>
      }
    >
      <HelpThread entries={entries} />
      <HelpReply
        state={state}
        label="Noch etwas dazu schreiben"
        send={(what) => change({ id, ...what })}
      />
    </Card>
  );
};

export default HelpAskPage;
