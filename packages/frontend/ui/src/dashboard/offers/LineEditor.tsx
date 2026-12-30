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
import { lineNet } from "@com.synergy/frontend-backend-dashboard/offers/lines";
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
import {
  ActionButton,
  CheckField,
  ProblemText,
  SelectField,
  TextField,
} from "./fields";

const newId = () => Math.random().toString(36).slice(2, 12);

/** „Positionen“: the lines of an offer, by group; one is open at a time. */
export const LineEditor = ({
  lines,
  customerType,
  errors,
  onChange,
}: {
  lines: readonly LineDraft[];
  customerType: CustomerType;
  errors: Record<string, string | undefined>;
  onChange: (lines: LineDraft[]) => void;
}) => {
  const [open, setOpen] = useState<string | null>(null);
  const articles = useGetArticlesQuery().data?.data ?? [];
  const margins = useGetCalculationValuesQuery().data?.data.margins;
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
  const unchecked = lines.filter(({ fromClaude }) => fromClaude).length;

  return (
    <div className="flex flex-col gap-5">
      {unchecked > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-cyan-50 p-3 text-sm text-cyan-950">
          <span>
            {unchecked} Zeilen hat Claude vorgeschlagen. Bitte Menge und Artikel
            prüfen.
          </span>
          <ActionButton
            icon={Check}
            onClick={() =>
              onChange(lines.map((line) => ({ ...line, fromClaude: false })))
            }
          >
            Alle geprüft
          </ActionButton>
        </div>
      )}
      {(Object.keys(OFFER_GROUPS) as OfferGroup[]).map((group) => {
        const own = lines.filter((line) => line.group === group);
        if (!own.length) return null;
        return (
          <section key={group} aria-label={OFFER_GROUPS[group]}>
            <h3 className="border-b border-gray-300 pb-1 text-sm font-semibold text-gray-900">
              {OFFER_GROUPS[group]}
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
                      onToggle={() =>
                        setOpen(open === line.id ? null : line.id)
                      }
                      onCheck={() => replace(line.id, { fromClaude: false })}
                    />
                    {open === line.id && (
                      <LineFields
                        line={line}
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
      })}
      {!lines.length && (
        <p className="text-sm text-gray-600">Noch keine Zeilen.</p>
      )}
      <ProblemText>{errors.lines}</ProblemText>
      <div className="flex flex-wrap items-end gap-3">
        <ActionButton icon={Plus} onClick={() => add(newHandLine(newId()))}>
          Eigene Zeile
        </ActionButton>
        {usable.length > 0 && (
          <SelectField
            label="Artikel dazu"
            hideLabel
            empty="Artikel aus der Liste dazu …"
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
  const read = readLine(line);
  const net = lineNet(read);
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-sm">
      <div className="min-w-0 flex-1 basis-52">
        <p className="break-words text-gray-900">
          {line.description || "(ohne Bezeichnung)"}
        </p>
        {line.type && <p className="break-words text-gray-600">{line.type}</p>}
        <p className="text-gray-600">
          {line.quantity || "?"} {UNITS[line.unit]}
          {read.unitCents !== null && ` × ${formatCents(read.unitCents)}`}
        </p>
        <p className="mt-1 flex flex-wrap gap-2 empty:hidden">
          {read.unitCents === null && (
            <StatusBadge tone="warning">Preis fehlt</StatusBadge>
          )}
          {isWrong && <StatusBadge tone="warning">Bitte prüfen</StatusBadge>}
          {line.optional && <StatusBadge>Auf Wunsch</StatusBadge>}
          {line.price?.assumed && (
            <StatusBadge tone="warning">Annahme</StatusBadge>
          )}
          {line.fromClaude && (
            <StatusBadge tone="info">Von Claude vorgeschlagen</StatusBadge>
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
            Geprüft
          </ActionButton>
        )}
        <ActionButton variant="quiet" onClick={onToggle}>
          {isOpen ? "Zuklappen" : "Ändern"}
          <span className="sr-only">: {line.description}</span>
        </ActionButton>
      </div>
    </div>
  );
};

const LineFields = ({
  line,
  errors,
  place,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: {
  line: LineDraft;
  errors: Record<string, string | undefined>;
  place: string;
  isFirst: boolean;
  isLast: boolean;
  onChange: (change: Partial<LineDraft>) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) => {
  const { unitCents } = readLine(line);
  const isCalculated =
    line.purchaseCents.trim() !== "" && line.markupPercent.trim() !== "";
  const error = (field: string) => errors[`${place}.${field}`];
  return (
    <div className="mt-3 rounded-lg bg-gray-50 p-3 sm:p-4">
      <ProblemText className="mb-2">{errors[place]}</ProblemText>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <TextField
          label="Bezeichnung"
          value={line.description}
          maxLength={OFFER_LIMITS.description}
          error={error("description")}
          onChange={(description) => onChange({ description })}
        />
        <TextField
          label="Produkt oder Zusatz"
          value={line.type}
          maxLength={OFFER_LIMITS.type}
          error={error("type")}
          onChange={(type) => onChange({ type })}
        />
        <TextField
          label="Menge"
          numeric
          value={line.quantity}
          error={error("quantity")}
          onChange={(quantity) => onChange({ quantity })}
        />
        <SelectField
          label="Einheit"
          options={UNITS}
          value={line.unit}
          error={error("unit")}
          onChange={(unit) => onChange({ unit: unit as Unit })}
        />
        <TextField
          label="Einkauf je Einheit"
          help="Sieht der Kunde nicht."
          numeric
          unit="€"
          value={line.purchaseCents}
          error={error("purchaseCents")}
          onChange={(purchaseCents) => onChange({ purchaseCents })}
        />
        <TextField
          label="Aufschlag"
          help="Sieht der Kunde nicht."
          numeric
          unit="%"
          value={line.markupPercent}
          error={error("markupPercent")}
          onChange={(markupPercent) => onChange({ markupPercent })}
        />
        <TextField
          label="Preis je Einheit für den Kunden"
          help={
            isCalculated
              ? "Gerechnet aus Einkauf und Aufschlag. Sie können ihn überschreiben."
              : undefined
          }
          numeric
          unit="€"
          value={
            isCalculated && unitCents !== null
              ? centsToInput(unitCents)
              : line.unitCents
          }
          error={error("unitCents")}
          onChange={(text) => onChange({ unitCents: text })}
        />
        <SelectField
          label="Teil des Angebots"
          options={OFFER_GROUPS}
          value={line.group}
          error={error("group")}
          onChange={(group) => onChange({ group: group as OfferGroup })}
        />
        <TextField
          label="Woher ist der Preis?"
          help={
            line.price
              ? describeProvenance(line.price)
              : "Leer: „Von Hand eingetragen“."
          }
          className="sm:col-span-2"
          maxLength={200}
          value={line.price?.source ?? ""}
          error={error("price")}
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
        label="Auf Wunsch"
        help="Steht auf dem Angebot, zählt aber nicht zur Summe."
        checked={line.optional}
        onChange={(optional) => onChange({ optional })}
      />
      <div className="mt-1 flex flex-wrap gap-2">
        <ActionButton
          icon={ArrowUp}
          disabled={isFirst}
          onClick={() => onMove(-1)}
        >
          Hinauf
        </ActionButton>
        <ActionButton
          icon={ArrowDown}
          disabled={isLast}
          onClick={() => onMove(1)}
        >
          Hinunter
        </ActionButton>
        <ActionButton variant="danger" icon={Trash2} onClick={onRemove}>
          Zeile löschen
        </ActionButton>
      </div>
    </div>
  );
};

export default LineEditor;
