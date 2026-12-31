"use client";

import { CheckCircle2, Circle, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  useCheckCompanyDomainMutation,
  useRemoveCompanyDomainMutation,
  useSaveDomainPurposesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companies";
import type { DomainView } from "@com.synergy/frontend-backend-dashboard/companies/domainStore";
import type {
  DnsEntry,
  DomainStage,
} from "@com.synergy/frontend-backend-dashboard/companies/domains";
import { formatUntil } from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import {
  ActionButton,
  CopyButton,
  ProblemText,
  Question,
} from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { StatusBadge, type StatusTone } from "../../shared/page/StatusBadge";
import { settingsProblem } from "../settingsProblem";
import { PurposeFields } from "./PurposeFields";
import { useT } from "../../shared/language/useT";

const TONES: Record<DomainStage, StatusTone> = {
  new: "neutral",
  waiting: "info",
  active: "success",
  broken: "warning",
};

const FAILED =
  "Das hat nicht geklappt. Bitte versuchen Sie es gleich noch einmal.";

/** An own address: what to type at the provider, checking, removing. */
export const DomainCard = ({
  domain,
  mayHaveDashboard,
}: {
  domain: DomainView;
  mayHaveDashboard: boolean;
}) => {
  const t = useT();
  const [check, { isLoading: isChecking }] = useCheckCompanyDomainMutation();
  const [savePurposes, { isLoading: isSaving }] =
    useSaveDomainPurposesMutation();
  const [remove, { isLoading: isRemoving }] = useRemoveCompanyDomainMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { id, host, status, entries } = domain;
  const isBusy = isChecking || isSaving || isRemoving;
  const isActive = status.stage === "active";

  const say = (error: unknown) =>
    setProblem(settingsProblem(error, FAILED).message);

  const look = async () => {
    setProblem(null);
    const result = await check(id);
    if ("error" in result) say(result.error);
    else setProblem(result.data!.problem);
  };

  return (
    <Card title={host}>
      <StatusBadge tone={TONES[status.stage]}>{t(status.label)}</StatusBadge>
      <p className="mt-2 max-w-prose text-sm text-gray-700">{t(status.text)}</p>
      <details open={!isActive} className="mt-4">
        <summary className="cursor-pointer text-sm font-medium text-gray-900">
          {t("Einträge bei Ihrem Domain-Anbieter")}
        </summary>
        <ol className="mt-3 flex flex-col gap-3">
          {entries.map((entry) => (
            <EntryRow key={`${entry.type}-${entry.fullName}`} entry={entry} />
          ))}
        </ol>
        {domain.hasMoreToCome && (
          <p className="mt-3 max-w-prose text-sm text-gray-600">
            {t(
              "Nach dem ersten „Prüfen“ kommen hier noch weitere Einträge dazu."
            )}
          </p>
        )}
      </details>

      <div className="mt-4 border-t border-gray-100 pt-3">
        <PurposeFields
          value={domain.purposes}
          mayHaveDashboard={mayHaveDashboard}
          disabled={isBusy}
          onChange={async (purposes) => {
            setProblem(null);
            const result = await savePurposes({ id, purposes });
            if ("error" in result) say(result.error);
          }}
        />
      </div>

      <ProblemText className="mt-3">{t(problem)}</ProblemText>
      {isAsking ? (
        <div className="mt-3">
          <Question
            confirm={t("Ja, entfernen")}
            variant="danger"
            isBusy={isRemoving}
            onConfirm={async () => {
              setProblem(null);
              const result = await remove(id);
              if ("error" in result) {
                setIsAsking(false);
                say(result.error);
              }
            }}
            onCancel={() => setIsAsking(false)}
          >
            <p className="font-semibold">{t(`${host} entfernen?`)}</p>
            <p className="mt-1">
              {t(
                "Links mit dieser Adresse funktionieren dann sofort nicht mehr. Die Einträge bei Ihrem Anbieter können Sie danach löschen."
              )}
            </p>
          </Question>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <ActionButton
            variant={isActive ? "secondary" : "primary"}
            icon={RefreshCw}
            isBusy={isChecking}
            disabled={isBusy}
            onClick={look}
          >
            {t("Prüfen")}
          </ActionButton>
          <ActionButton
            variant="quiet"
            icon={Trash2}
            disabled={isBusy}
            onClick={() => setIsAsking(true)}
          >
            {t("Entfernen")}
          </ActionButton>
          {domain.checkedAt && (
            <p className="text-sm text-gray-600">
              {t(`Zuletzt geprüft: ${formatUntil(domain.checkedAt)}`)}
            </p>
          )}
        </div>
      )}
    </Card>
  );
};

const EntryRow = ({ entry }: { entry: DnsEntry }) => {
  const t = useT();
  return (
    <li className="rounded-lg border border-gray-200 p-3 text-sm text-gray-900">
      <p className="flex items-center gap-2 font-medium">
        {entry.isDone ? (
          <CheckCircle2
            className="h-5 w-5 shrink-0 text-green-700"
            aria-hidden
          />
        ) : (
          <Circle className="h-5 w-5 shrink-0 text-gray-400" aria-hidden />
        )}
        {t(entry.why)}
        <span className="sr-only">
          {t(entry.isDone ? " Ist da." : " Fehlt noch.")}
        </span>
      </p>
      <dl className="mt-2 flex flex-col gap-2">
        <EntryValue label={t("Typ")} text={entry.type} />
        <EntryValue label={t("Name")} text={entry.name} canCopy>
          {entry.name !== entry.fullName && (
            <span className="block text-gray-600">
              {t(`Manche Anbieter wollen den ganzen Namen: ${entry.fullName}`)}
            </span>
          )}
        </EntryValue>
        <EntryValue label={t("Wert")} text={entry.value} canCopy />
      </dl>
    </li>
  );
};

/** One line of a DNS entry or of what a provider asks for. */
export const EntryValue = ({
  label,
  text,
  canCopy = false,
  children,
}: {
  label: string;
  text: string;
  canCopy?: boolean;
  children?: React.ReactNode;
}) => {
  const t = useT();
  return (
    <div className="grid gap-1 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-3">
      <dt className="text-gray-600">{label}</dt>
      <dd className="min-w-0 break-all">
        <span className="font-mono">{text}</span>
        {children}
      </dd>
      {canCopy && (
        <dd>
          <CopyButton text={text}>
            {t("Kopieren")}
            <span className="sr-only">: {label}</span>
          </CopyButton>
        </dd>
      )}
    </div>
  );
};

export default DomainCard;
