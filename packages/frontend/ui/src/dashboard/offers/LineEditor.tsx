"use client";

import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  useGetArticlesQuery,
  useGetCalculationValuesQuery,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  OFFER_GROUPS,
  OfferGroup,
  Unit,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import type { CustomerType } from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  FOR_ALL_SERVICES,
  isInPart,
  lineNet,
  ServicePart,
  serviceParts,
} from "@com.synergy/frontend-backend-dashboard/offers/lines";
import type { SubmitService } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import { OFFER_LIMITS } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  centsToInput,
  formatCents,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { describeProvenance } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import { StatusBadge } from "../shared/page/StatusBadge";
import {
  editLine,
  LineDraft,
  moveLine,
  newHandLine,
  numberText,
  readLine,
} from "./calculationDraft";
import { PartHeading, serviceName } from "./CalculationResult";
import {
  ActionButton,
  CheckField,
  ProblemText,
  SelectField,
  TextField,
} from "./fields";
import { useT } from "../shared/language/useT";

/** The sums by service as far as they are typed; no error while typing. */
function partsOf(
  lines: readonly LineDraft[],
  services: readonly SubmitService[]
): ServicePart[] {
  if (services.length < 2) return [];
  const read = lines.map(readLine);
  try {
    // „Auf Wunsch“ is not in the sum, but its line has to stand somewhere.
    const all = serviceParts(
      read.map((line) => ({ ...line, optional: false, unitCents: 0 })),
      services
    );
    const sums = serviceParts(read, services);
    return all.map((part) => sums.find(({ key }) => key === part.key) ?? part);
  } catch {
    // An amount is too large to add up; the editor says so.
    return [];
  }
}

const newId = () => Math.random().toString(36).slice(2, 12);

/** „Positionen“: the lines of an offer, by group; one is open at a time. */
export const LineEditor = ({
  lines,
  services,
  customerType,
  errors,
  onChange,
}: {
  lines: readonly LineDraft[];
  /** What the offer is about; from two on the lines stand by service. */
  services: readonly SubmitService[];
  customerType: CustomerType;
  errors: Record<string, string | undefined>;
  onChange: (lines: LineDraft[]) => void;
}) => {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const articles = useGetArticlesQuery().data?.data ?? [];
  const margins = useGetCalculationValuesQuery().data?.data.margins;
  const only = services.length === 1 ? { service: services[0].key } : {};
  const usable = articles.filter(
    ({ _id, active }) =>
      active && !lines.some(({ articleId }) => articleId === _id)
  );
  const replace = (id: string, change: Partial<LineDraft>) =>
    onChange(
      lines.map((line) => (line.id === id ? editLine(line, change) : line))
    );
  const add = (line: LineDraft) => {
    onChange([...lines, line]);
    setOpen(line.id);
  };
  const addArticle = (articleId: string) => {
    const article = usable.find(({ _id }) => _id === articleId);
    if (!article) return;
    add(
      newHandLine(newId(), {
        ...only,
        group: article.group,
        description: article.name,
        unit: article.unit,
        articleId,
        purchaseCents: article.price ? centsToInput(article.price.cents) : "",
        markupPercent: numberText(margins?.[customerType][article.group]),
        price: article.price && {
          source: article.price.source,
          assumed: article.price.assumed,
          asOf: article.price.asOf,
        },
      })
    );
  };
  const parts = partsOf(lines, services);
  const groupsOf = (part: readonly LineDraft[]) =>
    (Object.keys(OFFER_GROUPS) as OfferGroup[]).map((group) => {
      const own = part.filter((line) => line.group === group);
      if (!own.length) return null;
      return (
        <section key={group} aria-label={t(OFFER_GROUPS[group])}>
          <h3 className="border-b border-gray-300 pb-1 text-sm font-semibold text-gray-900">
            {t(OFFER_GROUPS[group])}
          </h3>
          <ul className="divide-y divide-gray-100">
            {own.map((line, position) => {
              const place = `lines.${lines.indexOf(line)}`;
              const isWrong = Object.keys(errors).some(
                (key) => key === place || key.startsWith(`${place}.`)
              );
              return (
                <li key={line.id} className="py-2.5">
                  <LineHead
                    line={line}
                    isWrong={isWrong}
                    isOpen={open === line.id}
                    onToggle={() => setOpen(open === line.id ? null : line.id)}
                    onCheck={() => replace(line.id, { fromClaude: false })}
                  />
                  {open === line.id && (
                    <LineFields
                      line={line}
                      services={services}
                      errors={errors}
                      place={place}
                      isFirst={position === 0}
                      isLast={position === own.length - 1}
                      onChange={(change) => replace(line.id, change)}
                      onMove={(step) =>
                        onChange(moveLine(lines, line.id, step))
                      }
                      onRemove={() =>
                        onChange(lines.filter(({ id }) => id !== line.id))
                      }
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      );
    });
  const unchecked = lines.filter(({ fromClaude }) => fromClaude).length;

  return (
    <div className="flex flex-col gap-5">
      {unchecked > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-cyan-50 p-3 text-sm text-cyan-950">
          <span>
            {t(
              `${unchecked} Zeilen hat Claude vorgeschlagen. Bitte Menge und Artikel prüfen.`
            )}
          </span>
          <ActionButton
            icon={Check}
            onClick={() =>
              onChange(lines.map((line) => ({ ...line, fromClaude: false })))
            }
          >
            {t("Alle geprüft")}
          </ActionButton>
        </div>
      )}
      {parts.length
        ? parts.map((part) => (
            <section
              key={part.key}
              aria-label={serviceName(part, t)}
              className="flex flex-col gap-4"
            >
              <PartHeading part={part} />
              {groupsOf(lines.filter((line) => isInPart(line, part, services)))}
            </section>
          ))
        : groupsOf(lines)}
      {!lines.length && (
        <p className="text-sm text-gray-600">{t("Noch keine Zeilen.")}</p>
      )}
      <ProblemText>{t(errors.lines)}</ProblemText>
      <div className="flex flex-wrap items-end gap-3">
        <ActionButton
          icon={Plus}
          onClick={() => add(newHandLine(newId(), only))}
        >
          {t("Eigene Zeile")}
        </ActionButton>
        {usable.length > 0 && (
          <SelectField
            label={t("Artikel dazu")}
            hideLabel
            empty={t("Artikel aus der Liste dazu …")}
            className="w-full sm:w-80"
            options={Object.fromEntries(
              usable.map(({ _id, name }) => [_id, name])
            )}
            value=""
            onChange={addArticle}
          />
        )}
      </div>
    </div>
  );
};

const LineHead = ({
  line,
  isWrong,
  isOpen,
  onToggle,
  onCheck,
}: {
  line: LineDraft;
  isWrong: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onCheck: () => void;
}) => {
  const t = useT();
  const read = readLine(line);
  const net = lineNet(read);
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-sm">
      <div className="min-w-0 flex-1 basis-52">
        <p className="break-words text-gray-900">
          {line.description || t("(ohne Bezeichnung)")}
        </p>
        {line.type && <p className="break-words text-gray-600">{line.type}</p>}
        <p className="text-gray-600">
          {line.quantity || "?"} {t(UNITS[line.unit])}
          {read.unitCents !== null && ` × ${formatCents(read.unitCents)}`}
        </p>
        <p className="mt-1 flex flex-wrap gap-2 empty:hidden">
          {read.unitCents === null && (
            <StatusBadge tone="warning">{t("Preis fehlt")}</StatusBadge>
          )}
          {isWrong && (
            <StatusBadge tone="warning">{t("Bitte prüfen")}</StatusBadge>
          )}
          {line.optional && <StatusBadge>{t("Auf Wunsch")}</StatusBadge>}
          {line.price?.assumed && (
            <StatusBadge tone="warning">{t("Annahme")}</StatusBadge>
          )}
          {line.fromClaude && (
            <StatusBadge tone="info">
              {t("Von Claude vorgeschlagen")}
            </StatusBadge>
          )}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {net !== null && (
          <span className="mr-2 font-semibold text-gray-900">
            {formatCents(net)}
          </span>
        )}
        {line.fromClaude && (
          <ActionButton variant="quiet" icon={Check} onClick={onCheck}>
            {t("Geprüft")}
          </ActionButton>
        )}
        <ActionButton variant="quiet" onClick={onToggle}>
          {t(isOpen ? "Zuklappen" : "Ändern")}
          <span className="sr-only">: {line.description}</span>
        </ActionButton>
      </div>
    </div>
  );
};

const LineFields = ({
  line,
  services,
  errors,
  place,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: {
  line: LineDraft;
  services: readonly SubmitService[];
  errors: Record<string, string | undefined>;
  place: string;
  isFirst: boolean;
  isLast: boolean;
  onChange: (change: Partial<LineDraft>) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  const { unitCents } = readLine(line);
  const isCalculated =
    line.purchaseCents.trim() !== "" && line.markupPercent.trim() !== "";
  const error = (field: string) => errors[`${place}.${field}`];
  return (
    <div className="mt-3 rounded-lg bg-gray-50 p-3 sm:p-4">
      <ProblemText className="mb-2">{t(errors[place])}</ProblemText>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <TextField
          label={t("Bezeichnung")}
          value={line.description}
          maxLength={OFFER_LIMITS.description}
          error={t(error("description"))}
          onChange={(description) => onChange({ description })}
        />
        <TextField
          label={t("Produkt oder Zusatz")}
          value={line.type}
          maxLength={OFFER_LIMITS.type}
          error={t(error("type"))}
          onChange={(type) => onChange({ type })}
        />
        <TextField
          label={t("Menge")}
          numeric
          value={line.quantity}
          error={t(error("quantity"))}
          onChange={(quantity) => onChange({ quantity })}
        />
        <SelectField
          label={t("Einheit")}
          options={t.all(UNITS)}
          value={line.unit}
          error={t(error("unit"))}
          onChange={(unit) => onChange({ unit: unit as Unit })}
        />
        <TextField
          label={t("Einkauf je Einheit")}
          help={t("Sieht der Kunde nicht.")}
          numeric
          unit="€"
          value={line.purchaseCents}
          error={t(error("purchaseCents"))}
          onChange={(purchaseCents) => onChange({ purchaseCents })}
        />
        <TextField
          label={t("Aufschlag")}
          help={t("Sieht der Kunde nicht.")}
          numeric
          unit="%"
          value={line.markupPercent}
          error={t(error("markupPercent"))}
          onChange={(markupPercent) => onChange({ markupPercent })}
        />
        <TextField
          label={t("Preis je Einheit für den Kunden")}
          help={t(
            isCalculated
              ? "Gerechnet aus Einkauf und Aufschlag. Sie können ihn überschreiben."
              : undefined
          )}
          numeric
          unit="€"
          value={
            isCalculated && unitCents !== null
              ? centsToInput(unitCents)
              : line.unitCents
          }
          error={t(error("unitCents"))}
          onChange={(text) => onChange({ unitCents: text })}
        />
        <SelectField
          label={t("Teil des Angebots")}
          options={t.all(OFFER_GROUPS)}
          value={line.group}
          error={t(error("group"))}
          onChange={(group) => onChange({ group: group as OfferGroup })}
        />
        {services.length > 1 && (
          <SelectField
            label={t("Gehört zu")}
            empty={t(FOR_ALL_SERVICES)}
            options={Object.fromEntries(
              services.map(({ key, name }) => [key, name])
            )}
            value={line.service ?? ""}
            onChange={(service) => onChange({ service: service || undefined })}
          />
        )}
        <TextField
          label={t("Woher ist der Preis?")}
          help={t(
            line.price
              ? describeProvenance(line.price)
              : "Leer: „Von Hand eingetragen“."
          )}
          className="sm:col-span-2"
          maxLength={200}
          value={line.price?.source ?? ""}
          error={t(error("price"))}
          onChange={(source) =>
            onChange({
              price: source
                ? {
                    source,
                    assumed: line.price?.assumed ?? false,
                    asOf: line.price?.asOf ?? todayInVienna(),
                  }
                : null,
            })
          }
        />
      </div>
      <CheckField
        label={t("Auf Wunsch")}
        help={t("Steht auf dem Angebot, zählt aber nicht zur Summe.")}
        checked={line.optional}
        onChange={(optional) => onChange({ optional })}
      />
      <div className="mt-1 flex flex-wrap gap-2">
        <ActionButton
          icon={ArrowUp}
          disabled={isFirst}
          onClick={() => onMove(-1)}
        >
          {t("Hinauf")}
        </ActionButton>
        <ActionButton
          icon={ArrowDown}
          disabled={isLast}
          onClick={() => onMove(1)}
        >
          {t("Hinunter")}
        </ActionButton>
        <ActionButton variant="danger" icon={Trash2} onClick={onRemove}>
          {t("Zeile löschen")}
        </ActionButton>
      </div>
    </div>
  );
};

export default LineEditor;
