"use client";

import { useState } from "react";
import {
  useAnswerHelpRequestMutation,
  useGetHelpInboxQuery,
} from "@com.synergy/frontend-backend-dashboard/api/help";
import {
  HELP_STATES,
  type HelpInboxEntry,
} from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  formatUntil,
  SUPPORT_LEVELS,
} from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { HelpReply } from "../../daily/help/HelpReply";
import { HELP_TONES } from "../../daily/help/helpState";
import { HelpThread } from "../../daily/help/HelpThread";
import { openCompany } from "../../companies/openCompany";
import { ActionButton, Choice } from "../../offers/fields";
import { SettingsLoading } from "../../settings/SettingsLoading";
import { Card } from "../../shared/page/Card";
import { linkClasses } from "../../shared/page/classes";
import { EmptyState } from "../../shared/page/EmptyState";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { useT } from "../../shared/language/useT";

/** „Betreiber“ → „Hilfe“: what the companies ask, and the answers. */
export const HelpInbox = () => {
  const t = useT();
  const query = useGetHelpInboxQuery();
  const [shown, setShown] = useState<"open" | "all">("open");
  const all = query.data?.data;
  if (!all) return <SettingsLoading query={query} />;
  const open = all.filter(({ state }) => state === "open");
  const requests = shown === "open" ? open : all;
  return (
    <div className="flex flex-col gap-4">
      <Choice
        label={t("Welche Fragen?")}
        options={{
          open: t(`Offen (${open.length})`),
          all: t(`Alle (${all.length})`),
        }}
        value={shown}
        onChange={setShown}
      />
      {requests.length ? (
        requests.map((request) => <Asked key={request.id} request={request} />)
      ) : (
        <EmptyState
          title={t(
            all.length ? "Alles beantwortet." : "Noch hat niemand gefragt."
          )}
        />
      )}
    </div>
  );
};

const Asked = ({ request }: { request: HelpInboxEntry }) => {
  const t = useT();
  const [answer] = useAnswerHelpRequestMutation();
  const { id, company, person, state, entries, page, problem, support } =
    request;
  return (
    <Card
      title={company.name}
      action={
        <StatusBadge tone={HELP_TONES[state]}>
          {t(HELP_STATES[state])}
        </StatusBadge>
      }
    >
      <dl className="mb-3 grid gap-x-4 gap-y-1 text-sm text-gray-900 sm:grid-cols-[max-content_minmax(0,1fr)]">
        <Fact name={t("Von")}>
          {person.name}
          {person.emailAddress && (
            <>
              ,{" "}
              <a href={`mailto:${person.emailAddress}`} className={linkClasses}>
                {person.emailAddress}
              </a>
            </>
          )}
        </Fact>
        {page && <Fact name={t("Seite")}>{page}</Fact>}
        {problem && <Fact name={t("Letzter Fehler")}>{t(problem)}</Fact>}
        <Fact name={t("Zugang")}>
          {t(
            support
              ? `${SUPPORT_LEVELS[support.level].label}, bis ${formatUntil(support.until)}`
              : "Keiner. Sie sehen nichts von dieser Firma."
          )}
        </Fact>
      </dl>
      <HelpThread entries={entries} />
      <HelpReply
        state={state}
        label={t(`Antwort an ${person.name}`)}
        send={(what) => answer({ id, ...what })}
      />
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {support && (
          <ActionButton
            onClick={() => openCompany(company.id, page || "/dashboard")}
          >
            {t("In diesen Bereich wechseln")}
          </ActionButton>
        )}
        <Link
          href={`/dashboard/betreiber/firmen/${company.id}`}
          className={linkClasses}
        >
          {t("Zur Firma")}
        </Link>
      </div>
    </Card>
  );
};

const Fact = ({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) => (
  <>
    <dt className="text-gray-600">{name}</dt>
    <dd className="min-w-0 break-words">{children}</dd>
  </>
);

export default HelpInbox;
