"use client";

import { useState } from "react";
import {
  useGetGuestDaysQuery,
  useGetKnownGuestsQuery,
  useOfferJobMutation,
} from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  isDayKey,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { parseEuro } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  ASSIGNMENT_LEVELS,
  type AssignmentLevel,
  parseAssignment,
  QUALIFICATION_KINDS,
  type QualificationKind,
} from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { useGetStepsQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useGetVaultsQuery } from "@com.synergy/frontend-backend-dashboard/vaultApi";
import {
  ActionButton,
  CheckField,
  Choice,
  ProblemText,
  SelectField,
  TextField,
} from "../../offers/fields";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { DayStrip } from "../crew/DayStrip";
import { useT } from "../../shared/language/useT";

const LEVELS = {
  work: ASSIGNMENT_LEVELS.work.name,
  read: ASSIGNMENT_LEVELS.read.name,
};

/** What the Subfirma may open: only what is ticked. */
const Ticks = ({
  legend,
  entries,
  chosen,
  onChange,
}: {
  legend: string;
  entries: { id: string; name: string }[];
  chosen: string[];
  onChange: (ids: string[]) => void;
}) => {
  const t = useT();
  return entries.length ? (
    <fieldset className="text-sm text-gray-900">
      <legend className="flex items-center gap-2">{legend}</legend>
      <ActionButton
        variant="flush"
        onClick={() =>
          onChange(
            chosen.length === entries.length ? [] : entries.map(({ id }) => id)
          )
        }
      >
        {t(`${chosen.length === entries.length ? "Keine" : "Alle"} ankreuzen`)}
      </ActionButton>
      <div className="max-h-60 overflow-y-auto">
        {entries.map(({ id, name }) => (
          <CheckField
            key={id}
            label={name}
            checked={chosen.includes(id)}
            onChange={(isOn) =>
              onChange(
                isOn ? [...chosen, id] : chosen.filter((entry) => entry !== id)
              )
            }
          />
        ))}
      </div>
    </fieldset>
  ) : null;
};

/** When a company shows it: is it free on these days? */
const FreeDays = ({ companyId, from }: { companyId: string; from: string }) => {
  const t = useT();
  const start = isDayKey(from) ? from : todayInVienna();
  const { data } = useGetGuestDaysQuery({ companyId, from: start });
  return data?.data ? (
    <div className="sm:col-span-6">
      <p className="mb-1 text-sm text-gray-900">
        {t("Freie Tage dieser Firma")}
      </p>
      <DayStrip days={data.data.slice(0, 28)} />
    </div>
  ) : null;
};

/** „Subfirma einladen“: the job in one sentence, when, and what it sees. */
export const OfferForm = ({
  submitId,
  onDone,
  onCancel,
}: {
  submitId: string;
  onDone: (mailSent: boolean) => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const access = useAccess();
  const { configOf } = useFeatures();
  const { data: known } = useGetKnownGuestsQuery();
  const { data: steps } = useGetStepsQuery(submitId);
  const { data: vaults } = useGetVaultsQuery({ submitId });
  const [offer, { isLoading }] = useOfferJobMutation();
  const needs = configOf("guestCompanies");

  const [companyId, setCompanyId] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [scope, setScope] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [level, setLevel] = useState<AssignmentLevel>("work");
  const [amount, setAmount] = useState("");
  const [stepIds, setStepIds] = useState<string[]>([]);
  const [vaultIds, setVaultIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<QualificationKind[] | null>(null);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const errors = problem?.fields ?? {};
  const requirements =
    picked ??
    ([
      needs.needsLicence && "licence",
      needs.needsInsurance && "insurance",
      needs.needsCourse && "course",
    ].filter(Boolean) as QualificationKind[]);

  const companies = Object.fromEntries(
    (known?.data ?? []).map(({ id, name }) => [id, name])
  );
  const submit = async () => {
    const parsed = parseAssignment({
      guestCompanyId: companyId || null,
      emailAddress,
      scope,
      from,
      to,
      level,
      stepIds,
      vaultIds,
      requirements,
      amountCents: amount.trim() ? (parseEuro(amount) ?? "?") : null,
    });
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await offer({ submitId, job: parsed.value });
    if ("error" in result) setProblem(settingsProblem(result.error));
    else onDone(result.data!.data.mailSent);
  };

  return (
    <div className="grid gap-4 sm:grid-cols-6">
      {Object.keys(companies).length > 0 && (
        <SelectField
          label={t("Firma")}
          className="sm:col-span-6"
          value={companyId}
          options={companies}
          empty={t("Neue Firma")}
          onChange={setCompanyId}
        />
      )}
      {!companyId && (
        <TextField
          label={t("E-Mail-Adresse der Firma")}
          type="email"
          className="sm:col-span-6"
          help={t("Annehmen kann nur, wer sich mit dieser Adresse anmeldet.")}
          value={emailAddress}
          error={t(errors.emailAddress)}
          onChange={setEmailAddress}
        />
      )}
      <TextField
        label={t("Worum geht es?")}
        className="sm:col-span-6"
        placeholder={t("Montage der Module am Süddach")}
        help={t(
          "Ein Satz ohne Namen des Kunden: Das Projekt sieht die Firma erst, wenn sie annimmt."
        )}
        value={scope}
        error={t(errors.scope)}
        onChange={setScope}
      />
      <TextField
        label={t("Erster Tag")}
        type="date"
        className="sm:col-span-3"
        value={from}
        error={t(errors.from)}
        onChange={setFrom}
      />
      <TextField
        label={t("Letzter Tag")}
        type="date"
        className="sm:col-span-3"
        value={to}
        error={t(errors.to)}
        onChange={setTo}
      />
      {companyId && <FreeDays companyId={companyId} from={from} />}
      <div className="text-sm text-gray-900 sm:col-span-6">
        <p className="mb-1">{t("Was dürfen die Leute der Firma?")}</p>
        <Choice
          label={t("Was dürfen die Leute der Firma?")}
          options={t.all(LEVELS)}
          value={level}
          onChange={setLevel}
        />
        <p className="mt-1 text-gray-600">{t(ASSIGNMENT_LEVELS[level].help)}</p>
      </div>
      <details className="sm:col-span-6">
        <summary className="min-h-[44px] cursor-pointer py-2.5 text-sm font-medium text-cyan-800">
          {t("Schritte, Unterlagen und Nachweise")}
        </summary>
        <div className="grid gap-4 pt-1 sm:grid-cols-2">
          <Ticks
            legend={t("Welche Schritte sieht die Firma?")}
            entries={((steps?.data?.steps ?? []) as any[]).map((step) => ({
              id: String(step._id),
              name: step.title,
            }))}
            chosen={stepIds}
            onChange={setStepIds}
          />
          <Ticks
            legend={t("Welche Ordner sieht die Firma?")}
            entries={((vaults?.data?.vaults ?? []) as any[]).map((vault) => ({
              id: String(vault._id),
              name: vault.title,
            }))}
            chosen={vaultIds}
            onChange={setVaultIds}
          />
          <fieldset className="text-sm text-gray-900">
            <legend>{t("Was muss die Firma gültig eingetragen haben?")}</legend>
            {(Object.keys(QUALIFICATION_KINDS) as QualificationKind[]).map(
              (kind) => (
                <CheckField
                  key={kind}
                  label={t(QUALIFICATION_KINDS[kind])}
                  checked={requirements.includes(kind)}
                  onChange={(isOn) =>
                    setPicked(
                      isOn
                        ? [...requirements, kind]
                        : requirements.filter((entry) => entry !== kind)
                    )
                  }
                />
              )
            )}
          </fieldset>
          {access.canSeePrices && (
            <TextField
              label={t("Vereinbarter Betrag (freiwillig)")}
              numeric
              unit={t("€ netto")}
              help={t(
                "Sehen nur Ihr Büro und die Administratoren der Subfirma."
              )}
              value={amount}
              error={t(errors.amountCents)}
              onChange={setAmount}
            />
          )}
        </div>
      </details>
      <div className="sm:col-span-6">
        <ProblemText className="mb-3">{t(problem?.message)}</ProblemText>
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
            {t("Auftrag anbieten")}
          </ActionButton>
          <ActionButton disabled={isLoading} onClick={onCancel}>
            {t("Abbrechen")}
          </ActionButton>
        </div>
      </div>
    </div>
  );
};
