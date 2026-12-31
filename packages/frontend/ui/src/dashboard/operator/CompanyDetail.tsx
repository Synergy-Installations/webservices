"use client";

import { ArrowLeft, Mail } from "lucide-react";
import { useState } from "react";
import {
  type OpenedCompany,
  useGetCompanyQuery,
  useInviteCompanyAdminMutation,
  useReleaseCompanyDomainMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companies";
import {
  slugHost,
  STATE_NAMES,
} from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import type { CompanyAdmin } from "@com.synergy/frontend-backend-dashboard/companies/forOperator";
import {
  formatUntil,
  SUPPORT_LEVELS,
} from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { openCompany } from "../companies/openCompany";
import {
  ActionButton,
  Hint,
  ProblemText,
  QueryState,
  Question,
} from "../offers/fields";
import { settingsProblem } from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { DetailList } from "../shared/page/DetailList";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { KIND_NAMES, numbersOf, STATE_HELP } from "./companies/companyDisplay";
import { CompanyBadge } from "./companies/CompanyBadge";
import { DeleteCard } from "./companies/DeleteCard";
import { ExtraTimeForm } from "./companies/ExtraTimeForm";
import { StateForm } from "./companies/StateForm";
import { useT } from "../shared/language/useT";

const LIST = "/dashboard/betreiber/firmen";

/** One company for the operator: counts, state, first admin, addresses. */
export const CompanyDetail = ({ id }: { id: string }) => {
  const t = useT();
  const query = useGetCompanyQuery(id);
  const company = query.data?.data;
  const isMissing =
    (query.error as { status?: unknown } | undefined)?.status === 404;
  return (
    <div className="flex flex-col gap-4">
      <p>
        <Link
          href={LIST}
          className={`${linkClasses} inline-flex min-h-[44px] items-center gap-1 text-sm`}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("Alle Firmen")}
        </Link>
      </p>
      {company ? (
        <Company company={company} />
      ) : isMissing ? (
        <EmptyState title={t("Diese Firma gibt es nicht.")} />
      ) : (
        <QueryState
          query={query}
          failed={t("Die Firma konnte nicht geladen werden.")}
        />
      )}
    </div>
  );
};

const Company = ({ company }: { company: OpenedCompany }) => {
  const t = useT();
  const { support } = company;
  const { isOn } = useFeatures();
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="min-w-0 break-words text-xl font-semibold text-gray-900">
          {company.name}
        </h2>
        <CompanyBadge company={company} />
      </div>

      {company.awaitsRelease && (
        <Hint title={t("Wartet auf Ihre Freigabe")}>
          {t(
            `Die Firma hat sich selbst angelegt und kann bis dahin nur lesen. Zum Freigeben unten bei „Zustand ändern“ auf „${STATE_NAMES.active}“ stellen; die Firma bekommt dann eine E-Mail.`
          )}
        </Hint>
      )}
      <Card title={t("Überblick")}>
        <DetailList
          rows={[
            { label: t("Art"), value: KIND_NAMES[company.kind] },
            ...(company.createdAt
              ? [
                  {
                    label: t("Angelegt"),
                    value: formatUntil(company.createdAt),
                  },
                ]
              : []),
            ...numbersOf(company, new Date(), t),
          ]}
        />
      </Card>

      {!company.deletedAt && (
        <>
          <ExtraTimeForm
            key={company.withoutPlan?.extraTimeUntil ?? ""}
            company={company}
          />

          <Card title={t("Zugang für Hilfe")}>
            {support ? (
              <>
                <p className="text-sm text-gray-900">
                  {t(
                    `Die Firma lässt Sie hinein: ${SUPPORT_LEVELS[support.level].label}, bis ${formatUntil(support.until)}. Jeder Besuch steht in ihrem Änderungsprotokoll.`
                  )}
                </p>
                <div className="mt-3">
                  <ActionButton
                    onClick={() => openCompany(company.id, "/dashboard")}
                  >
                    {t("In diesen Bereich wechseln")}
                  </ActionButton>
                </div>
              </>
            ) : (
              <p className="max-w-prose text-sm text-gray-600">
                {t(
                  "Sie können Projekte, Nachrichten, Kunden und Preise dieser Firma nicht öffnen. Braucht sie Hilfe, gibt sie Ihnen selbst Zugang: bei „Einstellungen“ unter „Zugang für Hilfe“."
                )}
              </p>
            )}
          </Card>

          <Card title={t("Administratoren")}>
            {company.admins.length ? (
              <ul className="divide-y divide-gray-100">
                {company.admins.map((admin) => (
                  <AdminRow
                    key={admin.id}
                    admin={admin}
                    companyId={company.id}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-600">
                {t("Hier steht niemand.")}
              </p>
            )}
          </Card>

          <Card title={t("Adressen")}>
            <ul className="divide-y divide-gray-100 text-sm text-gray-900">
              {company.slug && (
                <li className="break-all py-2.5">{slugHost(company.slug)}</li>
              )}
              {company.domains.map(({ host }) => (
                <DomainRow key={host} host={host} companyId={company.id} />
              ))}
            </ul>
          </Card>

          <Card title={t("Zustand ändern")}>
            <p className="mb-3 max-w-prose text-sm text-gray-600">
              {t(
                `Jetzt: ${STATE_NAMES[company.state]}. ${STATE_HELP[company.state]}`
              )}
            </p>
            <StateForm key={company.state} company={company} />
          </Card>
        </>
      )}

      {isOn("companyClosing") && <DeleteCard company={company} />}
    </>
  );
};

const AdminRow = ({
  admin,
  companyId,
}: {
  admin: CompanyAdmin;
  companyId: string;
}) => {
  const t = useT();
  const [invite, { isLoading }] = useInviteCompanyAdminMutation();
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const send = async () => {
    setMessage("");
    setProblem(null);
    const result = await invite({ id: companyId, adminId: admin.id });
    if (!("error" in result) && result.data!.data.mailSent) {
      setMessage("Die Einladung ging noch einmal hinaus.");
      return;
    }
    const isTooMany =
      "error" in result &&
      (result.error as { status?: unknown } | undefined)?.status === 429;
    setProblem(
      isTooMany
        ? "Das waren gerade viele Einladungen. Bitte in einer Stunde noch einmal versuchen."
        : "Die Einladung ging nicht hinaus. Bitte gleich noch einmal versuchen."
    );
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-sm">
      <div className="min-w-0 flex-1 basis-48">
        {admin.name && <p className="text-gray-900">{admin.name}</p>}
        <p className="break-all text-gray-600">{admin.emailAddress}</p>
        <p role="status" className="text-green-800 empty:hidden">
          {t(message)}
        </p>
        <ProblemText>{t(problem)}</ProblemText>
      </div>
      {!admin.hasAccount && (
        <>
          <StatusBadge tone="warning">{t("Noch nicht angemeldet")}</StatusBadge>
          <ActionButton icon={Mail} isBusy={isLoading} onClick={send}>
            {t("Noch einmal einladen")}
          </ActionButton>
        </>
      )}
    </li>
  );
};

const DomainRow = ({
  host,
  companyId,
}: {
  host: string;
  companyId: string;
}) => {
  const t = useT();
  const [release, { isLoading }] = useReleaseCompanyDomainMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="break-all">{host}</span>
        {!isAsking && (
          <ActionButton variant="quiet" onClick={() => setIsAsking(true)}>
            {t("Freigeben")}
          </ActionButton>
        )}
      </div>
      {isAsking && (
        <Question
          confirm={t("Ja, freigeben")}
          variant="danger"
          isBusy={isLoading}
          onConfirm={async () => {
            setProblem(null);
            const result = await release({ id: companyId, host });
            if ("error" in result) {
              setIsAsking(false);
              setProblem(
                settingsProblem(
                  result.error,
                  "Freigeben hat nicht geklappt. Bitte gleich noch einmal versuchen."
                ).message
              );
            }
          }}
          onCancel={() => setIsAsking(false)}
        >
          {t(
            `Die Firma ist unter ${host} dann nicht mehr erreichbar, und jemand anderer kann die Adresse eintragen.`
          )}
        </Question>
      )}
      <ProblemText>{t(problem)}</ProblemText>
    </li>
  );
};

export default CompanyDetail;
