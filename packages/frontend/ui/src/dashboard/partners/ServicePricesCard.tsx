"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSaveServicePricesMutation } from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  OFFER_GROUPS,
  OfferGroup,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import type { CalculationValues } from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import { centsToInput } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { describeProvenance } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import { isPlant } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import {
  hasNumbers,
  parseServicePrices,
  POSITION_LIMITS,
  POSITION_UNITS,
  PositionUnit,
  pricesOf,
  ServicePosition,
  ServicePrices,
  unitCost,
} from "@com.synergy/frontend-backend-dashboard/services/positions";
import type { ServiceSummary } from "@com.synergy/frontend-backend-dashboard/services/summary";
import { numberText } from "../offers/calculationDraft";
import {
  ActionButton,
  CheckField,
  newProvenance,
  ProblemText,
  ProvenanceFields,
  SelectField,
  TextField,
  TypedProvenance,
} from "../offers/fields";
import { FIELDS_WRONG, Problem, problemOf } from "../offers/problem";
import { useServices } from "../services/useServices";
import { SaveRow } from "../settings/SaveRow";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useGoodsGroups } from "./useGoodsGroups";

interface PositionDraft extends Omit<ServicePosition, "cents" | "hours"> {
  cents: string;
  hours: string;
}

const draftsOf = ({ positions }: ServicePrices): PositionDraft[] =>
  positions.map((position) => ({
    ...position,
    cents: position.cents === null ? "" : centsToInput(position.cents),
    hours: numberText(position.hours),
  }));

/**
 * „Typische Positionen“ of every service except Photovoltaik, which is
 * calculated by kWp with the values above. Only with „Leistungen“.
 */
export const ServicePricesCards = ({
  values,
}: {
  values: CalculationValues;
}) => {
  const t = useT();
  const services = useServices().filter(
    (service) =>
      !isPlant(service) && (service.isOn || values.services?.[service.key])
  );
  if (!services.length) return null;
  return (
    <section aria-labelledby="service-prices" className="mt-8">
      <h2 id="service-prices" className="text-base font-semibold text-gray-900">
        {t("Typische Positionen je Leistung")}
      </h2>
      <p className="mb-4 mt-1 max-w-prose text-sm text-gray-600">
        {t(
          "Woraus ein Angebot meistens besteht. Je Position tragen Sie ein, was Material kostet und wie lange die Arbeit dauert. Die Arbeitszeit wird mit dem Stundensatz unter „Reicht der Preis?“ gerechnet. Der Aufschlag kommt in der Kalkulation dazu."
        )}
      </p>
      <div className="flex flex-col gap-4">
        {services.map((service) => (
          <ServicePricesCard
            key={service.key}
            service={service}
            values={values}
          />
        ))}
      </div>
    </section>
  );
};

const ServicePricesCard = ({
  service,
  values,
}: {
  service: ServiceSummary;
  values: CalculationValues;
}) => {
  const t = useT();
  const stored = pricesOf(service, values.services);
  const [save, { isLoading }] = useSaveServicePricesMutation();
  const [isOpen, setIsOpen] = useState(false);
  const [drafts, setDrafts] = useState(() => draftsOf(stored));
  const [provenance, setProvenance] = useState<TypedProvenance>(
    stored.provenance ?? newProvenance()
  );
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const errors = problem?.fields ?? {};
  const isDirty =
    JSON.stringify(drafts) !== JSON.stringify(draftsOf(stored)) ||
    (!!stored.provenance &&
      JSON.stringify(provenance) !== JSON.stringify(stored.provenance));
  const { hourCents } = values.check;
  const open = stored.positions.filter(
    (position) =>
      position.usual &&
      !position.goods &&
      unitCost(position, service.measure.unit, hourCents).cents === null
  ).length;

  const change = (next: PositionDraft[]) => {
    setDrafts(next);
    setIsSaved(false);
  };
  const reset = (prices: ServicePrices) => {
    setDrafts(draftsOf(prices));
    setProvenance(prices.provenance ?? newProvenance());
    setProblem(null);
  };
  const move = (index: number, step: -1 | 1) => {
    const next = [...drafts];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    change(next);
  };

  const submit = async () => {
    const body = { service: service.key, positions: drafts, provenance };
    const parsed = parseServicePrices(body);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save(body);
    if ("error" in result) {
      setProblem(problemOf(result.error));
      return;
    }
    reset(pricesOf(service, result.data!.data.services));
    setIsSaved(true);
  };

  return (
    <Card
      title={service.name}
      action={
        <ActionButton variant="quiet" onClick={() => setIsOpen(!isOpen)}>
          {t(isOpen ? "Zuklappen" : "Ändern")}
          <span className="sr-only">: {service.name}</span>
        </ActionButton>
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
        {!stored.positions.length ? (
          <StatusBadge tone="warning">{t("Noch leer")}</StatusBadge>
        ) : open ? (
          <StatusBadge tone="warning">
            {t(
              open === 1
                ? "Bei einer Position fehlt der Preis"
                : `Bei ${open} Positionen fehlt der Preis`
            )}
          </StatusBadge>
        ) : (
          <StatusBadge tone="success">{t("Eingetragen")}</StatusBadge>
        )}
        {stored.provenance && (
          <span>{t(describeProvenance(stored.provenance))}</span>
        )}
        {isDirty && !isOpen && (
          <span className="font-medium text-amber-900">
            {t("Nicht gespeichert")}
          </span>
        )}
      </div>
      {isOpen && (
        <div className="mt-3">
          <ProblemText className="mb-3">
            {t(errors.positions ?? errors.service)}
          </ProblemText>
          <ul className="flex flex-col gap-4">
            {drafts.map((draft, index) => (
              <PositionFields
                key={draft.id}
                draft={draft}
                measure={service.measure}
                errorOf={(field) => errors[`positions.${index}.${field}`]}
                isFirst={index === 0}
                isLast={index === drafts.length - 1}
                onChange={(next) =>
                  change(
                    drafts.map((entry) =>
                      entry.id === draft.id ? { ...entry, ...next } : entry
                    )
                  )
                }
                onMove={(step) => move(index, step)}
                onRemove={() =>
                  change(drafts.filter(({ id }) => id !== draft.id))
                }
              />
            ))}
          </ul>
          {drafts.length < POSITION_LIMITS.positions && (
            <div className="mt-4">
              <ActionButton
                icon={Plus}
                onClick={() => change([...drafts, newPosition()])}
              >
                {t("Position dazu")}
              </ActionButton>
            </div>
          )}
          {(hasNumbers(stored.positions) ||
            drafts.some(
              ({ cents, hours }) => cents.trim() || hours.trim()
            )) && (
            <div className="mt-5 border-t border-gray-100 pt-4">
              <ProvenanceFields
                value={provenance}
                errors={{ source: errors.source }}
                onChange={(next) => {
                  setProvenance(next);
                  setIsSaved(false);
                }}
              />
            </div>
          )}
          <SaveRow
            isDirty={isDirty}
            isSaving={isLoading}
            isSaved={isSaved}
            problem={t(problem?.message ?? null)}
            onSave={submit}
            onDiscard={() => reset(stored)}
          />
        </div>
      )}
    </Card>
  );
};

const newPosition = (): PositionDraft => ({
  id: `n${Math.random().toString(36).slice(2, 12)}`,
  name: "",
  group: "labour",
  unit: "flat",
  cents: "",
  hours: "",
  goods: null,
  usual: true,
});

const PositionFields = ({
  draft,
  measure,
  errorOf,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: {
  draft: PositionDraft;
  measure: ServiceSummary["measure"];
  errorOf: (field: string) => string | undefined;
  isFirst: boolean;
  isLast: boolean;
  onChange: (change: Partial<PositionDraft>) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  const goods = useGoodsGroups([draft.goods ?? ""]);
  const units = {
    ...t.all(POSITION_UNITS),
    // „Anzahl (Stück)“ says more than „Kennzahl der Leistung“.
    ...(measure.label || measure.unit
      ? {
          measure: [measure.label, measure.unit && `(${measure.unit})`]
            .filter(Boolean)
            .join(" "),
        }
      : {}),
  };
  return (
    <li className="rounded-lg bg-gray-50 p-3 sm:p-4">
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <TextField
          label={t("Bezeichnung")}
          className="sm:col-span-2"
          value={draft.name}
          maxLength={POSITION_LIMITS.name}
          error={t(errorOf("name"))}
          onChange={(name) => onChange({ name })}
        />
        <SelectField
          label={t("Gezählt wird nach")}
          options={units}
          value={draft.unit}
          error={t(errorOf("unit"))}
          onChange={(unit) => onChange({ unit: unit as PositionUnit })}
        />
        <SelectField
          label={t("Teil des Angebots")}
          options={t.all(OFFER_GROUPS)}
          value={draft.group}
          error={t(errorOf("group"))}
          onChange={(group) => onChange({ group: group as OfferGroup })}
        />
        <TextField
          label={t("Material und Fremdkosten je Einheit")}
          numeric
          unit="€"
          value={draft.cents}
          error={t(errorOf("cents"))}
          onChange={(cents) => onChange({ cents })}
        />
        <TextField
          label={t("Arbeitszeit je Einheit, alle Personen zusammen")}
          numeric
          unit="h"
          value={draft.hours}
          error={t(errorOf("hours"))}
          onChange={(hours) => onChange({ hours })}
        />
        <SelectField
          label={t("Artikel aus der Warengruppe")}
          help={t("Ein gewählter Artikel ersetzt diese Position im Angebot.")}
          empty={t("Keine")}
          options={goods}
          value={draft.goods ?? ""}
          onChange={(value) =>
            onChange({ goods: (value || null) as PositionDraft["goods"] })
          }
        />
        <CheckField
          label={t("Meistens dabei")}
          help={t("In einem neuen Angebot schon angehakt.")}
          checked={draft.usual}
          onChange={(usual) => onChange({ usual })}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <ActionButton
          icon={ArrowUp}
          disabled={isFirst}
          onClick={() => onMove(-1)}
        >
          {t("Hinauf")}
          <span className="sr-only">: {draft.name}</span>
        </ActionButton>
        <ActionButton
          icon={ArrowDown}
          disabled={isLast}
          onClick={() => onMove(1)}
        >
          {t("Hinunter")}
          <span className="sr-only">: {draft.name}</span>
        </ActionButton>
        <ActionButton variant="danger" icon={Trash2} onClick={onRemove}>
          {t("Position löschen")}
          <span className="sr-only">: {draft.name}</span>
        </ActionButton>
      </div>
    </li>
  );
};

export default ServicePricesCards;
