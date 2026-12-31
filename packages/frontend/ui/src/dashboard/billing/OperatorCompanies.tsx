"use client";

import { useState } from "react";
import {
  useEndSubscriptionMutation,
  useGetCompanySubscriptionQuery,
  useMarkPaymentMutation,
  useSaveAgreementMutation,
  useStartSubscriptionMutation,
} from "@com.synergy/frontend-backend-dashboard/api/billing";
import type {
  SubscriptionDetails,
  SubscriptionRow,
} from "@com.synergy/frontend-backend-dashboard/billing/pages";
import {
  type BillingInterval,
  INTERVALS,
  type Plan,
  priceText,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import {
  isRunning,
  type PaymentView,
} from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import {
  readNumber,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  centsToInput,
  parseEuro,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ActionButton,
  CheckField,
  Hint,
  ProblemText,
  QueryState,
  Question,
  SelectField,
  TextField,
} from "../offers/fields";
import { FIELDS_WRONG, type Problem, problemOf } from "../offers/problem";
import { SaveRow } from "../settings/SaveRow";
import { Card } from "../shared/page/Card";
import { DetailList } from "../shared/page/DetailList";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { factsOf, inUrgentOrder } from "./operatorFacts";
import { PaymentList } from "./PaymentList";
import { dayText, stateName, stateTone } from "./texts";
import { useT } from "../shared/language/useT";

const WRONG_AMOUNT = "Bitte einen Betrag eintragen, z. B. 12,50.";
const WRONG_NUMBER = "Bitte eine ganze Zahl eintragen.";

const readWhole = (text: string): number | null => {
  const number = readNumber(text);
  return number !== null && Number.isInteger(number) && number >= 0
    ? number
    : null;
};

const Part = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section className="border-t border-gray-200 pt-4">
    <h4 className="mb-2 text-sm font-semibold text-gray-900">{title}</h4>
    {children}
  </section>
);

/** Paying by invoice, and more time before the company can only read. */
const Agreement = ({ row }: { row: SubscriptionRow }) => {
  const t = useT();
  const stored = {
    mayPayByInvoice: row.mayPayByInvoice,
    extraTimeUntil: row.extraTimeUntil
      ? todayInVienna(new Date(row.extraTimeUntil))
      : "",
  };
  const [draft, setDraft] = useState(stored);
  const [save, { isLoading, isSuccess, error }] = useSaveAgreementMutation();
  const isDirty =
    draft.mayPayByInvoice !== stored.mayPayByInvoice ||
    draft.extraTimeUntil !== stored.extraTimeUntil;
  return (
    <Part title={t("Ausgemacht")}>
      <CheckField
        label={t("Darf auf Rechnung bezahlen")}
        help={t("Sie schreiben die Rechnung und tragen ein, wenn bezahlt ist.")}
        checked={draft.mayPayByInvoice}
        onChange={(mayPayByInvoice) => setDraft({ ...draft, mayPayByInvoice })}
      />
      <TextField
        label={t("Mehr Zeit bis")}
        type="date"
        className="max-w-xs"
        help={t(
          "Bis zu diesem Tag kann die Firma alles nutzen, auch wenn etwas offen ist."
        )}
        value={draft.extraTimeUntil}
        onChange={(extraTimeUntil) => setDraft({ ...draft, extraTimeUntil })}
      />
      <SaveRow
        isDirty={isDirty}
        isSaving={isLoading}
        isSaved={isSuccess}
        problem={t(error ? problemOf(error).message : null)}
        onSave={() =>
          save({
            companyId: row.company.id,
            mayPayByInvoice: draft.mayPayByInvoice,
            extraTimeUntil: draft.extraTimeUntil || null,
          })
        }
        onDiscard={() => setDraft(stored)}
      />
    </Part>
  );
};

const priceInputs = (plan: Plan | undefined, interval: BillingInterval) => {
  const text = (cents: number | null | undefined) =>
    cents === null || cents === undefined ? "" : centsToInput(cents);
  return interval === "year"
    ? { base: text(plan?.yearCents), person: text(plan?.personYearCents) }
    : { base: text(plan?.monthCents), person: text(plan?.personMonthCents) };
};

/** Starts a plan by hand; the price can be another one than usual. */
const StartForm = ({
  details,
  onDone,
}: {
  details: SubscriptionDetails;
  onDone: () => void;
}) => {
  const t = useT();
  const plans = details.plans.filter(({ retired }) => !retired);
  const [start, { isLoading }] = useStartSubscriptionMutation();
  const [draft, setDraft] = useState(() => {
    const plan = plans[0];
    const interval: BillingInterval =
      plan && plan.monthCents === null ? "year" : "month";
    return {
      planId: plan?.id ?? "",
      interval,
      persons: "0",
      trialDays: String(plan?.trialDays ?? 0),
      ...priceInputs(plan, interval),
    };
  });
  const [problem, setProblem] = useState<Problem | null>(null);
  const errors = problem?.fields ?? {};
  const choose = (planId: string, interval: BillingInterval) => {
    const plan = plans.find(({ id }) => id === planId);
    setDraft({
      ...draft,
      planId,
      interval,
      trialDays: String(plan?.trialDays ?? 0),
      ...priceInputs(plan, interval),
    });
  };
  const persons = readWhole(draft.persons);

  const submit = async () => {
    const [baseCents, personCents] = [draft.base, draft.person].map(parseEuro);
    const trialDays = readWhole(draft.trialDays);
    const wrong: Problem["fields"] = {
      ...(baseCents === null ? { baseCents: WRONG_AMOUNT } : {}),
      ...(persons === null ? { persons: WRONG_NUMBER } : {}),
      ...(persons && personCents === null ? { personCents: WRONG_AMOUNT } : {}),
      ...(trialDays === null ? { trialDays: WRONG_NUMBER } : {}),
    };
    if (persons === null || trialDays === null || Object.keys(wrong).length) {
      setProblem({ message: FIELDS_WRONG, fields: wrong });
      return;
    }
    setProblem(null);
    const result = await start({
      companyId: details.row.company.id,
      planId: draft.planId,
      interval: draft.interval,
      persons,
      baseCents,
      personCents: persons ? personCents : null,
      trialDays,
    });
    if ("error" in result) setProblem(problemOf(result.error));
    else onDone();
  };

  if (!plans.length) {
    return (
      <p className="text-sm text-gray-600">
        {t("Bitte zuerst ein Paket anlegen.")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t("Paket")}
          options={Object.fromEntries(plans.map(({ id, name }) => [id, name]))}
          value={draft.planId}
          error={t(errors.planId)}
          onChange={(planId) => choose(planId, draft.interval)}
        />
        <SelectField
          label={t("Bezahlt wird")}
          options={t.all({
            month: INTERVALS.month.name,
            year: INTERVALS.year.name,
          })}
          value={draft.interval}
          onChange={(interval) =>
            choose(draft.planId, interval as BillingInterval)
          }
        />
        <TextField
          label={t(`Preis ${INTERVALS[draft.interval].per}`)}
          unit={t("Euro")}
          numeric
          help={t("Ohne Umsatzsteuer. Er kann vom Paket abweichen.")}
          value={draft.base}
          error={t(errors.baseCents)}
          onChange={(base) => setDraft({ ...draft, base })}
        />
        <TextField
          label={t("Weitere Personen")}
          numeric
          value={draft.persons}
          error={t(errors.persons)}
          onChange={(value) => setDraft({ ...draft, persons: value })}
        />
        {!!persons && (
          <TextField
            label={t(`Jede weitere Person ${INTERVALS[draft.interval].per}`)}
            unit={t("Euro")}
            numeric
            value={draft.person}
            error={t(errors.personCents)}
            onChange={(person) => setDraft({ ...draft, person })}
          />
        )}
        <TextField
          label={t("Kostenlos testen")}
          unit={t("Tage")}
          numeric
          value={draft.trialDays}
          error={t(errors.trialDays)}
          onChange={(trialDays) => setDraft({ ...draft, trialDays })}
        />
      </div>
      <ProblemText>{t(problem?.message)}</ProblemText>
      <div className="flex flex-col gap-2 sm:flex-row">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          {t("Paket auf Rechnung starten")}
        </ActionButton>
        <ActionButton disabled={isLoading} onClick={onDone}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

const Running = ({ details }: { details: SubscriptionDetails }) => {
  const t = useT();
  const { row } = details;
  const [isOpen, setIsOpen] = useState(false);
  const [end, { isLoading, error }] = useEndSubscriptionMutation();
  if (!isRunning(row.subscription.state)) {
    return isOpen ? (
      <Part title={t("Paket starten")}>
        <StartForm details={details} onDone={() => setIsOpen(false)} />
      </Part>
    ) : (
      <div>
        <ActionButton onClick={() => setIsOpen(true)}>
          {t("Paket auf Rechnung starten")}
        </ActionButton>
      </div>
    );
  }
  return isOpen ? (
    <Question
      confirm={t("Heute beenden")}
      variant="danger"
      isBusy={isLoading}
      onConfirm={async () => {
        const result = await end(row.company.id);
        if (!("error" in result)) setIsOpen(false);
      }}
      onCancel={() => setIsOpen(false)}
    >
      {t(
        `„${row.subscription.planName}“ für ${row.company.name} heute beenden? Die Firma kann dann noch lesen und ihre Daten herunterladen. Geld wird nicht von selbst zurückgezahlt.`
      )}
      <ProblemText className="mt-2">
        {t(error && problemOf(error).message)}
      </ProblemText>
    </Question>
  ) : (
    <div>
      <ActionButton variant="flush" onClick={() => setIsOpen(true)}>
        {t("Paket heute beenden")}
      </ActionButton>
    </div>
  );
};

/** Writes down what came in for an invoice of our own. */
const PaymentEntry = ({
  companyId,
  payment,
}: {
  companyId: string;
  payment: PaymentView;
}) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState({
    number: payment.number,
    paidOn: todayInVienna(),
  });
  const [mark, { isLoading }] = useMarkPaymentMutation();
  const [problem, setProblem] = useState<Problem | null>(null);
  // Those of Stripe are kept there.
  if (payment.mode !== null) return null;

  const save = async (state: PaymentView["state"]) => {
    setProblem(null);
    const result = await mark({
      companyId,
      paymentId: payment.id,
      state,
      ...draft,
    });
    if ("error" in result) setProblem(problemOf(result.error));
    else setIsOpen(false);
  };
  if (!isOpen) {
    return (
      <ActionButton
        variant={payment.state === "open" ? "secondary" : "quiet"}
        className="mt-2"
        onClick={() => setIsOpen(true)}
      >
        {t(payment.state === "open" ? "Zahlung eintragen" : "Berichtigen")}
        <span className="sr-only">: {t(payment.text)}</span>
      </ActionButton>
    );
  }
  return (
    <div className="mt-2 rounded-lg bg-gray-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("Rechnungsnummer")}
          maxLength={60}
          value={draft.number}
          error={problem?.fields.number}
          onChange={(number) => setDraft({ ...draft, number })}
        />
        <TextField
          label={t("Bezahlt am")}
          type="date"
          value={draft.paidOn}
          error={problem?.fields.paidOn}
          onChange={(paidOn) => setDraft({ ...draft, paidOn })}
        />
      </div>
      <ProblemText className="mt-2">{t(problem?.message)}</ProblemText>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton
          variant="primary"
          isBusy={isLoading}
          onClick={() => save("paid")}
        >
          {t("Als bezahlt eintragen")}
        </ActionButton>
        {payment.state === "open" ? (
          <>
            <ActionButton disabled={isLoading} onClick={() => save("open")}>
              {t("Nur Nummer speichern")}
            </ActionButton>
            <ActionButton
              variant="quiet"
              disabled={isLoading}
              onClick={() => save("void")}
            >
              {t("Stornieren")}
            </ActionButton>
          </>
        ) : (
          <ActionButton disabled={isLoading} onClick={() => save("open")}>
            {t("Wieder offen")}
          </ActionButton>
        )}
        <ActionButton
          variant="quiet"
          disabled={isLoading}
          onClick={() => setIsOpen(false)}
        >
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

const Details = ({ companyId }: { companyId: string }) => {
  const t = useT();
  const query = useGetCompanySubscriptionQuery(companyId);
  const details = query.data?.data;
  if (!details) {
    return (
      <QueryState
        query={query}
        failed={t("Das Abo dieser Firma konnte nicht geladen werden.")}
      />
    );
  }
  const { row, invoiceData: data, terms, uidCheck, tax } = details;
  const { subscription } = row;
  return (
    <div className="flex flex-col gap-4">
      <DetailList
        rows={[
          ...(isRunning(subscription.state)
            ? [
                {
                  label: t("Paket"),
                  value: [
                    subscription.planName,
                    t(priceText(subscription.netCents, subscription.interval)),
                    subscription.persons > 0 &&
                      t(`${subscription.persons} weitere Personen`),
                  ]
                    .filter(Boolean)
                    .join(", "),
                },
              ]
            : []),
          ...(isRunning(subscription.state) && subscription.discount
            ? [
                {
                  label: t(`Gutschein ${subscription.discount.code}`),
                  value: t(subscription.discount.text),
                },
              ]
            : []),
          ...(row.cancelReason
            ? [{ label: t("Grund der Kündigung"), value: row.cancelReason }]
            : []),
          {
            label: t("Rechnung an"),
            value: data.street
              ? `${data.company}\n${data.street}\n${data.postalCode} ${data.city}, ${data.country}\n${data.email}`
              : t("Noch keine Daten eingetragen"),
          },
          ...(data.uid
            ? [
                {
                  label: t("UID-Nummer"),
                  value: `${data.uid} (${
                    {
                      none: t("nicht geprüft"),
                      pending: t("Prüfung läuft"),
                      valid: t("gültig"),
                      invalid: t("nicht gültig"),
                    }[uidCheck.state]
                  }${t(
                    uidCheck.checkedAt
                      ? `, geprüft am ${dayText(uidCheck.checkedAt)}`
                      : ""
                  )})`,
                },
              ]
            : []),
          {
            label: t("Umsatzsteuer"),
            value: tax.percent
              ? `${String(tax.percent).replace(".", ",")} %`
              : t(tax.note),
          },
          ...(terms
            ? [
                {
                  label: t("Bedingungen"),
                  value: t(
                    `${terms.version || t("ohne Stand")}, angenommen am ${dayText(terms.at)}${terms.by ? ` von ${terms.by}` : ""}`
                  ),
                },
              ]
            : []),
        ]}
      />
      <Running details={details} />
      <Agreement
        key={`${row.mayPayByInvoice}${row.extraTimeUntil}`}
        row={row}
      />
      <Part title={t("Rechnungen")}>
        {details.payments.length ? (
          <PaymentList
            payments={details.payments}
            action={(payment) => (
              <PaymentEntry
                key={`${payment.state}${payment.number}`}
                companyId={companyId}
                payment={payment}
              />
            )}
          />
        ) : (
          <p className="text-sm text-gray-600">{t("Noch keine.")}</p>
        )}
      </Part>
    </div>
  );
};

const CompanyLine = ({ row }: { row: SubscriptionRow }) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const { company, subscription } = row;
  const facts = factsOf(row, t);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="break-words font-medium text-gray-900">
            {company.name}
          </span>
          <StatusBadge tone={stateTone(subscription)}>
            {t(stateName(subscription))}
          </StatusBadge>
        </span>
        <ActionButton
          variant={isOpen ? "quiet" : "secondary"}
          onClick={() => setIsOpen(!isOpen)}
        >
          {t(isOpen ? "Zuklappen" : "Öffnen")}
          <span className="sr-only">: {company.name}</span>
        </ActionButton>
      </div>
      {facts.length > 0 && (
        <p className="mt-1 text-sm text-gray-600">{facts.join(" · ")}</p>
      )}
      {isOpen && (
        <div className="mt-3 rounded-lg border border-gray-200 p-3 sm:p-4">
          <Details companyId={company.id} />
        </div>
      )}
    </li>
  );
};

/** Which company has what; open money first. */
export const OperatorCompanies = ({
  rows,
}: {
  rows: readonly SubscriptionRow[];
}) => {
  const t = useT();
  const open = rows.filter(({ subscription }) => subscription.openInvoice);
  return (
    <Card title={t("Firmen")}>
      {open.length > 0 && (
        <div className="mb-4">
          <Hint>
            {t(
              open.length === 1
                ? "Bei 1 Firma ist eine Zahlung offen."
                : `Bei ${open.length} Firmen ist eine Zahlung offen.`
            )}
          </Hint>
        </div>
      )}
      {rows.length ? (
        <ul className="divide-y divide-gray-100">
          {inUrgentOrder(rows).map((row) => (
            <CompanyLine key={row.company.id} row={row} />
          ))}
        </ul>
      ) : (
        <EmptyState title={t("Noch keine Firmen")}>
          {t("Neue Firmen legen Sie unter „Firmen“ an.")}
        </EmptyState>
      )}
    </Card>
  );
};

export default OperatorCompanies;
