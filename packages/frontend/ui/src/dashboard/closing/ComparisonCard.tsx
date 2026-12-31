import { Scale } from "lucide-react";
import { useState } from "react";
import {
  ClosingView,
  useDecideComparisonMutation,
} from "@com.synergy/frontend-backend-dashboard/api/closing";
import {
  basisOf,
  COMPARISON_GROUPS,
  COMPARISON_STATES,
  ComparisonChoice,
  ComparisonState,
  choiceLabels,
  DecidedRow,
  DECISION_LIMITS,
  needsDecision,
} from "@com.synergy/frontend-backend-dashboard/closing/comparison";
import { formatQuantity } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { UNITS } from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  formatCents,
  timesCents,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ActionButton,
  Choice,
  ProblemText,
  Question,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge, StatusTone } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";

type Prices = NonNullable<ClosingView["prices"]>;

const TONES: Record<ComparisonState, StatusTone> = {
  same: "success",
  more: "info",
  less: "warning",
  new: "info",
  omitted: "warning",
  unknown: "neutral",
};

const amount = (row: DecidedRow, quantity: number, t: Translate): string =>
  `${formatQuantity(quantity)} ${t(UNITS[row.unit])}`;

/** „Angebot 10 Stück · gemacht 12 Stück“ */
const amounts = (row: DecidedRow, t: Translate): string =>
  row.group === "extra"
    ? t("Nicht im Angebot")
    : [
        t(
          row.offered
            ? `Angebot ${amount(row, row.offered, t)}`
            : "Nicht im Angebot"
        ),
        t(
          row.actual === null
            ? "gemacht: nicht eingetragen"
            : `gemacht ${amount(row, row.actual, t)}`
        ),
      ].join(" · ");

/** What the difference is worth. */
const difference = (row: DecidedRow): string => {
  if (row.unitCents === null) return "Preis fehlt";
  if (row.actual === null) return "";
  const cents = timesCents(row.unitCents, row.actual - row.offered);
  return `${cents > 0 ? "+" : ""}${formatCents(cents)}`;
};

const DecisionForm = ({
  row,
  isBusy,
  onSave,
  onCancel,
}: {
  row: DecidedRow;
  isBusy: boolean;
  onSave: (choice: ComparisonChoice, reason: string) => void;
  onCancel?: () => void;
}) => {
  const t = useT();
  const [choice, setChoice] = useState<ComparisonChoice>(
    row.decision?.choice ??
      (row.blocked || row.state === "unknown" ? "offered" : "actual")
  );
  const [reason, setReason] = useState(row.decision?.reason ?? "");
  return (
    <div className="mt-2 space-y-3">
      <Choice
        label={t(`Wie soll „${row.name}“ in die Rechnung?`)}
        options={t.all(choiceLabels(row))}
        value={choice}
        onChange={setChoice}
      />
      <TextField
        label={t("Grund")}
        value={reason}
        maxLength={DECISION_LIMITS.reason}
        placeholder={t("z. B. mit dem Kunden am Telefon ausgemacht")}
        onChange={setReason}
      />
      <div className="flex flex-wrap gap-2">
        <ActionButton
          isBusy={isBusy}
          disabled={!reason.trim()}
          onClick={() => onSave(choice, reason)}
        >
          {t("Festhalten")}
        </ActionButton>
        {onCancel && (
          <ActionButton variant="quiet" disabled={isBusy} onClick={onCancel}>
            {t("Abbrechen")}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

const Row = ({
  submitId,
  row,
  mayDecide,
}: {
  submitId: string;
  row: DecidedRow;
  mayDecide: boolean;
}) => {
  const t = useT();
  const [decide, { isLoading, error }] = useDecideComparisonMutation();
  const [isEditing, setIsEditing] = useState(false);
  const isOpen = needsDecision(row) && (!row.decision || isEditing);
  const save = async (choice: ComparisonChoice, reason: string) => {
    const result = await decide({
      submitId,
      decisions: [{ key: row.key, basis: basisOf(row), choice, reason }],
    });
    if (!("error" in result)) setIsEditing(false);
  };
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <p className="break-words font-medium text-gray-900">{row.name}</p>
          <p className="break-words text-sm text-gray-600">
            {[t(COMPARISON_GROUPS[row.group]), row.detail, amounts(row, t)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {(row.blocked || row.note) && (
            <p className="text-sm text-gray-600">
              {t(row.blocked ?? row.note)}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {needsDecision(row) && (
            <span className="text-sm font-medium text-gray-900">
              {t(difference(row))}
            </span>
          )}
          <StatusBadge tone={TONES[row.state]}>
            {t(COMPARISON_STATES[row.state])}
          </StatusBadge>
        </div>
      </div>
      {row.isOutdated && (
        <p className="mt-1 text-sm text-amber-900">
          {t("Die Zahlen haben sich geändert. Bitte noch einmal entscheiden.")}
        </p>
      )}
      {row.decision && !isEditing && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-gray-900">
          <span className="min-w-0 break-words">
            <span className="font-medium">
              {t(choiceLabels(row)[row.decision.choice])}
            </span>
            : {row.decision.reason}
          </span>
          {mayDecide && (
            <ActionButton variant="quiet" onClick={() => setIsEditing(true)}>
              {t("Ändern")}
            </ActionButton>
          )}
        </div>
      )}
      {isOpen &&
        (mayDecide ? (
          <DecisionForm
            // Another quantity: start again with the right words.
            key={basisOf(row)}
            row={row}
            isBusy={isLoading}
            onSave={save}
            onCancel={isEditing ? () => setIsEditing(false) : undefined}
          />
        ) : (
          <p className="mt-1 text-sm text-gray-600">
            {t("Noch nicht entschieden.")}
          </p>
        ))}
      <ProblemText className="mt-2">
        {t(error && problemOf(error).message)}
      </ProblemText>
    </li>
  );
};

/** Several rows nobody wrote down: one answer for all of them. */
const DecideAll = ({
  submitId,
  rows,
}: {
  submitId: string;
  rows: DecidedRow[];
}) => {
  const t = useT();
  const [decide, { isLoading, error }] = useDecideComparisonMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [reason, setReason] = useState("");
  if (!isAsking) {
    return (
      <ActionButton className="mt-3" onClick={() => setIsAsking(true)}>
        {t(`${rows.length} nicht eingetragene wie angeboten verrechnen`)}
      </ActionButton>
    );
  }
  return (
    <div className="mt-3">
      <Question
        confirm={t("Festhalten")}
        isBusy={isLoading}
        onCancel={() => setIsAsking(false)}
        onConfirm={async () => {
          const result = await decide({
            submitId,
            decisions: rows.map((row) => ({
              key: row.key,
              basis: basisOf(row),
              choice: "offered" as const,
              reason,
            })),
          });
          if (!("error" in result)) setIsAsking(false);
        }}
      >
        <p>
          {t(
            "Bei diesen Zeilen hat niemand eingetragen, was verbaut wurde. Alle mit der Menge aus dem Angebot verrechnen?"
          )}
        </p>
        <TextField
          className="mt-3"
          label={t("Grund, gilt für alle")}
          value={reason}
          maxLength={DECISION_LIMITS.reason}
          onChange={setReason}
        />
        <ProblemText className="mt-2">
          {t(error && problemOf(error).message)}
        </ProblemText>
      </Question>
    </div>
  );
};

/** „Angebot gegen Leistung“: line by line, and what goes into the invoice. */
export const ComparisonCard = ({
  submitId,
  prices,
}: {
  submitId: string;
  prices: Prices;
}) => {
  const t = useT();
  const { offer, rows, totals, mayDecide } = prices;
  const [showsSame, setShowsSame] = useState(false);
  const different = rows.filter(needsDecision);
  const same = rows.filter((row) => !needsDecision(row));
  const unknown = different.filter(
    (row) => row.state === "unknown" && !row.decision
  );
  return (
    <Card title={t("Angebot gegen Leistung")} icon={Scale}>
      {!rows.length ? (
        <EmptyState title={t("Noch nichts zu vergleichen")}>
          {t(
            "Dafür braucht es ein angenommenes Angebot, Zusatzleistungen oder verbautes Material."
          )}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-gray-600">
            {t(
              offer
                ? `Verglichen mit ${offer.name}. `
                : "Es gibt kein angenommenes Angebot. "
            )}
            {t(
              totals.undecided
                ? totals.undecided === 1
                  ? "Eine Abweichung ist noch offen."
                  : `${totals.undecided} Abweichungen sind noch offen.`
                : different.length
                  ? "Alle Abweichungen sind entschieden."
                  : "Alles wie angeboten."
            )}
          </p>
          {mayDecide && unknown.length > 1 && (
            <DecideAll submitId={submitId} rows={unknown} />
          )}
          <ul className="mt-2 divide-y divide-gray-100">
            {[...different, ...(showsSame ? same : [])].map((row) => (
              <Row
                key={row.key}
                submitId={submitId}
                row={row}
                mayDecide={mayDecide}
              />
            ))}
          </ul>
          {same.length > 0 && (
            <ActionButton
              variant="flush"
              onClick={() => setShowsSame((shown) => !shown)}
            >
              {t(
                showsSame
                  ? "Gleiche Zeilen ausblenden"
                  : same.length === 1
                    ? "1 Zeile ist gleich, anzeigen"
                    : `${same.length} Zeilen sind gleich, anzeigen`
              )}
            </ActionButton>
          )}
          <dl className="mt-3 grid gap-x-4 gap-y-1 border-t border-gray-200 pt-3 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-4 sm:block">
              <dt className="text-gray-600">{t("Angebot netto")}</dt>
              <dd className="font-medium text-gray-900">
                {formatCents(totals.offeredCents)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 sm:block">
              <dt className="text-gray-600">
                {t(
                  totals.undecided
                    ? "Nach jetzigem Stand netto"
                    : "Zu verrechnen netto"
                )}
              </dt>
              <dd className="font-semibold text-gray-900">
                {formatCents(totals.billedCents)}
              </dd>
            </div>
          </dl>
          {totals.withoutPrice > 0 && (
            <p className="mt-2 text-sm text-amber-900">
              {t(
                totals.withoutPrice === 1
                  ? "Bei einer Zeile fehlt der Preis, sie ist nicht mitgezählt."
                  : `Bei ${totals.withoutPrice} Zeilen fehlt der Preis, sie sind nicht mitgezählt.`
              )}
            </p>
          )}
        </>
      )}
    </Card>
  );
};

export default ComparisonCard;
