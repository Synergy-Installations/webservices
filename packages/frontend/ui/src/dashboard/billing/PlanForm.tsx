"use client";

import { useState } from "react";
import { useSavePlanMutation } from "@com.synergy/frontend-backend-dashboard/api/billing";
import {
  parsePlan,
  type Plan,
  PLAN_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import {
  ROOM_KEYS,
  type Room,
} from "@com.synergy/frontend-backend-dashboard/billing/rooms";
import {
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import {
  FEATURE_GROUPS,
  featureDefinition,
  type FeatureKey,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  ActionButton,
  CheckField,
  Hint,
  ProblemText,
  TextField,
} from "../offers/fields";
import { FIELDS_WRONG, type Problem, problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import {
  hasNewPrice,
  LIMIT_FIELDS,
  planBodyOf,
  type PlanDraft,
  planDraftOf,
  PRICE_FIELDS,
  type PriceField,
} from "./planDraft";
import { useT } from "../shared/language/useT";

/** What a plan can include: not the functions only the operator has. */
const GROUPS = FEATURE_GROUPS.map(({ key, name, features }) => ({
  key,
  name,
  features: (features as readonly FeatureKey[]).filter(
    (feature) => !featureDefinition(feature).operatorOnly
  ),
})).filter(({ features }) => features.length);

const toggled = <T,>(list: readonly T[], entry: T, on: boolean): T[] =>
  on ? [...list, entry] : list.filter((other) => other !== entry);

const Group = ({
  title,
  help,
  error,
  children,
}: {
  title: string;
  help?: string;
  error?: string;
  children: React.ReactNode;
}) => (
  <fieldset className="border-t border-gray-100 pt-4">
    <legend className="float-left mb-1 w-full text-sm font-semibold text-gray-900">
      {title}
    </legend>
    <div className="clear-both">
      {help && <p className="mb-3 text-sm text-gray-600">{help}</p>}
      {children}
      <ProblemText className="mt-2">{error}</ProblemText>
    </div>
  </fieldset>
);

/** Creates or changes a plan. */
export const PlanForm = ({
  plan,
  companies = 0,
  onDone,
  onCancel,
}: {
  plan: Plan | null;
  /** How many run on it now. */
  companies?: number;
  onDone: (text: string) => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSavePlanMutation();
  const [draft, setDraft] = useState<PlanDraft>(() => planDraftOf(plan));
  const [problem, setProblem] = useState<Problem | null>(null);
  const change = (part: Partial<PlanDraft>) => setDraft({ ...draft, ...part });
  const errors = problem?.fields ?? {};
  const parsed = parsePlan(planBodyOf(draft));

  const submit = async () => {
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save({ id: plan?.id ?? null, plan: parsed.value });
    if ("error" in result) setProblem(problemOf(result.error));
    else onDone(t(`„${parsed.value.name}“ ist gespeichert.`));
  };

  const limit = (room: Room) => (
    <TextField
      key={room}
      label={t(LIMIT_FIELDS[room].label, "Platz")}
      unit={t(LIMIT_FIELDS[room].unit)}
      numeric
      placeholder={t("ohne Grenze")}
      value={draft.limits[room]}
      error={t(errors[`limits.${room}`])}
      onChange={(value) =>
        change({ limits: { ...draft.limits, [room]: value } })
      }
    />
  );
  const isPriceNew =
    !!plan &&
    companies > 0 &&
    "value" in parsed &&
    hasNewPrice(plan, parsed.value);

  return (
    <Card title={t(plan ? `„${plan.name}“ ändern` : "Neues Paket")} highlight>
      <div className="flex flex-col gap-4">
        <TextField
          label={t("Name")}
          maxLength={PLAN_LIMITS.name}
          value={draft.name}
          error={t(errors.name)}
          onChange={(name) => change({ name })}
        />
        <TextField
          label={t("Kurz gesagt")}
          maxLength={PLAN_LIMITS.description}
          value={draft.description}
          error={t(errors.description)}
          onChange={(description) => change({ description })}
        />
        <TextField
          label={t("Das ist dabei")}
          help={t(
            "Ein Punkt je Zeile. Die Grenzen von unten kommen von selbst dazu."
          )}
          rows={4}
          value={draft.points}
          error={t(errors.points)}
          onChange={(points) => change({ points })}
        />

        <Group
          title={t("Preise")}
          help={t(
            "In Euro ohne Umsatzsteuer. Leer heißt: gibt es nicht. 0 heißt: kostenlos."
          )}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(PRICE_FIELDS) as PriceField[]).map((key) => (
              <TextField
                key={key}
                label={t(PRICE_FIELDS[key])}
                unit={t("Euro")}
                numeric
                value={draft[key]}
                error={t(errors[key])}
                onChange={(value) => change({ [key]: value })}
              />
            ))}
            <TextField
              label={t("Kostenlos testen")}
              unit={t("Tage")}
              numeric
              value={draft.trialDays}
              error={t(errors.trialDays)}
              onChange={(trialDays) => change({ trialDays })}
            />
          </div>
          {isPriceNew && (
            <div className="mt-3">
              <Hint>
                {t(
                  `Der neue Preis gilt für neue Bestellungen. Wer das Paket schon hat (${companies}), zahlt weiter den alten Preis, bis Sie den neuen ankündigen.`
                )}
              </Hint>
            </div>
          )}
        </Group>

        <Group title={t("Grenzen")} help={t("Leer heißt: ohne Grenze.")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {ROOM_KEYS.map(limit)}
          </div>
          <CheckField
            label={t("Eigene Internetadresse")}
            checked={draft.limits.ownDomain}
            onChange={(ownDomain) =>
              change({ limits: { ...draft.limits, ownDomain } })
            }
          />
          <CheckField
            label={t("Anmeldung über die eigene Firma (Single Sign-on)")}
            checked={draft.limits.singleSignOn}
            onChange={(singleSignOn) =>
              change({ limits: { ...draft.limits, singleSignOn } })
            }
          />
        </Group>

        <Group title={t("Funktionen")}>
          <CheckField
            label={t("Alle Funktionen")}
            checked={draft.features === null}
            onChange={(all) => change({ features: all ? null : [] })}
          />
          {draft.features !== null &&
            GROUPS.map(({ key, name, features }) => {
              const chosen = draft.features ?? [];
              const count = features.filter((feature) =>
                chosen.includes(feature)
              ).length;
              return (
                <details key={key} className="border-t border-gray-100">
                  <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 text-sm text-gray-900">
                    <span>{t(name)}</span>
                    <span className="text-gray-600">
                      {t(`${count} von ${features.length}`)}
                    </span>
                  </summary>
                  <div className="pb-2">
                    {features.map((feature) => (
                      <CheckField
                        key={feature}
                        label={t(featureDefinition(feature).name)}
                        checked={chosen.includes(feature)}
                        onChange={(on) =>
                          change({ features: toggled(chosen, feature, on) })
                        }
                      />
                    ))}
                  </div>
                </details>
              );
            })}
        </Group>

        <Group title={t("Für wen")} error={t(errors.kinds)}>
          {(Object.keys(NEW_COMPANY_KINDS) as NewCompanyKind[]).map((kind) => (
            <CheckField
              key={kind}
              label={t(NEW_COMPANY_KINDS[kind])}
              checked={draft.kinds.includes(kind)}
              onChange={(on) =>
                change({ kinds: toggled(draft.kinds, kind, on) })
              }
            />
          ))}
          <CheckField
            label={t("Zur Auswahl anbieten")}
            help={t("Sonst können nur Sie es bei einer Firma starten.")}
            checked={draft.visible}
            onChange={(visible) => change({ visible })}
          />
          <TextField
            label={t("Platz in der Liste")}
            help={t("Die kleinste Zahl steht vorne.")}
            numeric
            className="max-w-xs"
            value={draft.order}
            error={t(errors.order)}
            onChange={(order) => change({ order })}
          />
        </Group>

        <ProblemText>{t(problem?.message)}</ProblemText>
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
            {t("Speichern")}
          </ActionButton>
          <ActionButton disabled={isLoading} onClick={onCancel}>
            {t("Abbrechen")}
          </ActionButton>
        </div>
      </div>
    </Card>
  );
};

export default PlanForm;
