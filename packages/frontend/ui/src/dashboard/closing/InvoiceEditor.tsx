import { Eye, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useSaveInvoiceMutation } from "@com.synergy/frontend-backend-dashboard/api/invoice";
import {
  Invoice,
  INVOICE_LIMITS,
  InvoiceErrors,
  invoiceTotals,
  isLastInvoice,
  lineWords,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  Unit,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  CUSTOMER_TYPES,
  CustomerType,
} from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  formatCents,
  timesCents,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { describeProvenance } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import {
  ActionButton,
  ProblemText,
  SelectField,
  TextField,
} from "../offers/fields";
import { Problem, problemOf } from "../offers/problem";
import { TaxFields } from "../offers/TaxFields";
import { Card } from "../shared/page/Card";
import { StatusBadge } from "../shared/page/StatusBadge";
import {
  DeductionForm,
  editInvoiceLine,
  formOf,
  InvoiceForm,
  LineForm,
  newDeduction,
  newInvoiceLine,
  readForm,
} from "./invoiceForm";
import { InvoiceSums } from "./InvoiceView";

type Errors = Record<string, string | undefined>;

/** Sums of what is typed; null while an amount is too large to add up. */
const sumsOf = (form: InvoiceForm) => {
  try {
    return invoiceTotals(readForm(form));
  } catch {
    return null;
  }
};

const LineItem = ({
  line,
  place,
  errors,
  isOpen,
  onToggle,
  onChange,
  onRemove,
}: {
  line: LineForm;
  place: string;
  errors: Errors;
  isOpen: boolean;
  onToggle: () => void;
  onChange: (change: Partial<LineForm>) => void;
  onRemove: () => void;
}) => {
  const [read] = readForm({
    lines: [line],
    deductions: [],
  } as unknown as InvoiceForm).lines;
  const isWrong = Object.keys(errors).some(
    (key) => key === place || key.startsWith(`${place}.`)
  );
  const error = (field: string) => errors[`${place}.${field}`];
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-sm">
        <div className="min-w-0 flex-1 basis-52">
          <p className="break-words text-gray-900">
            {line.description || "(ohne Bezeichnung)"}
          </p>
          {line.detail && (
            <p className="break-words text-gray-600">{line.detail}</p>
          )}
          <p className="text-gray-600">{lineWords(read)}</p>
          <p className="mt-1 flex flex-wrap gap-2 empty:hidden">
            {isWrong && <StatusBadge tone="warning">Bitte prüfen</StatusBadge>}
            {line.price?.assumed && (
              <StatusBadge tone="warning">Annahme</StatusBadge>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {read.unitCents !== null && (
            <span className="mr-2 font-semibold text-gray-900">
              {formatCents(timesCents(read.unitCents, read.quantity))}
            </span>
          )}
          <ActionButton variant="quiet" onClick={onToggle}>
            {isOpen ? "Zuklappen" : "Ändern"}
            <span className="sr-only">: {line.description}</span>
          </ActionButton>
        </div>
      </div>
      {isOpen && (
        <div className="mt-3 rounded-lg bg-gray-50 p-3 sm:p-4">
          <ProblemText className="mb-2">{errors[place]}</ProblemText>
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            <TextField
              className="sm:col-span-2"
              label="Bezeichnung"
              rows={2}
              value={line.description}
              maxLength={INVOICE_LIMITS.description}
              error={error("description")}
              onChange={(description) => onChange({ description })}
            />
            <TextField
              className="sm:col-span-2"
              label="Zusatz"
              value={line.detail}
              maxLength={INVOICE_LIMITS.detail}
              error={error("detail")}
              onChange={(detail) => onChange({ detail })}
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
              label="Preis je Einheit netto"
              numeric
              unit="€"
              value={line.unitCents}
              error={error("unitCents")}
              help={line.price ? describeProvenance(line.price) : undefined}
              onChange={(unitCents) => onChange({ unitCents })}
            />
          </div>
          <ActionButton
            variant="quiet"
            icon={Trash2}
            className="-ml-3 mt-2"
            onClick={onRemove}
          >
            Zeile löschen
          </ActionButton>
        </div>
      )}
    </li>
  );
};

const DeductionItem = ({
  entry,
  place,
  errors,
  onChange,
  onRemove,
}: {
  entry: DeductionForm;
  place: string;
  errors: Errors;
  onChange: (change: Partial<DeductionForm>) => void;
  onRemove: () => void;
}) => {
  const error = (field: string) => errors[`${place}.${field}`];
  if (entry.invoiceId) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-x-4 py-2.5 text-sm text-gray-900">
        <span className="min-w-0 break-words">
          {entry.label} {entry.number}
          <span className="block text-gray-600">
            Netto {entry.netCents} €, USt {entry.taxCents} €
          </span>
        </span>
        <ActionButton variant="quiet" icon={Trash2} onClick={onRemove}>
          Nicht abziehen
        </ActionButton>
      </li>
    );
  }
  return (
    <li className="grid gap-x-4 gap-y-3 py-3 sm:grid-cols-2">
      <TextField
        label="Nummer der Rechnung"
        value={entry.number}
        maxLength={INVOICE_LIMITS.number}
        error={error("number")}
        onChange={(number) => onChange({ number })}
      />
      <TextField
        label="Datum"
        type="date"
        value={entry.day}
        error={error("day")}
        onChange={(day) => onChange({ day })}
      />
      <TextField
        label="Netto"
        numeric
        unit="€"
        value={entry.netCents}
        error={error("netCents")}
        onChange={(netCents) => onChange({ netCents })}
      />
      <TextField
        label="Umsatzsteuer"
        numeric
        unit="€"
        value={entry.taxCents}
        error={error("taxCents")}
        onChange={(taxCents) => onChange({ taxCents })}
      />
      <div>
        <ActionButton
          variant="quiet"
          icon={Trash2}
          className="-ml-3"
          onClick={onRemove}
        >
          Abzug löschen
        </ActionButton>
      </div>
    </li>
  );
};

/** A draft to work on. What is typed stays, whatever the server answers. */
export const InvoiceEditor = ({
  submitId,
  invoice,
  checkLabel = "Ansehen und freigeben",
  onStore,
  onDirty,
  onCheck,
}: {
  submitId: string;
  invoice: Invoice;
  checkLabel?: string;
  /** Stored somewhere else than at the project. */
  onStore?: (
    revision: number,
    content: InvoiceForm
  ) => Promise<{ error?: unknown; invoice?: Invoice }>;
  onDirty: (isDirty: boolean) => void;
  onCheck: () => void;
}) => {
  const [form, setForm] = useState(() => formOf(invoice.content));
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [save] = useSaveInvoiceMutation();
  const [isLoading, setIsLoading] = useState(false);
  const errors: Errors = (problem?.fields ?? {}) as InvoiceErrors;
  const sums = useMemo(() => sumsOf(form), [form]);
  const isDirty =
    JSON.stringify(form) !== JSON.stringify(formOf(invoice.content));

  const set = (change: Partial<InvoiceForm>) => {
    setForm((before) => ({ ...before, ...change }));
    setIsSaved(false);
    onDirty(true);
  };
  const setLine = (id: string, change: Partial<LineForm>) =>
    set({
      lines: form.lines.map((line) =>
        line.id === id ? editInvoiceLine(line, change) : line
      ),
    });

  const storeAtProject = async (revision: number, content: InvoiceForm) => {
    const result = await save({
      submitId,
      invoiceId: invoice._id,
      revision,
      content,
    });
    return "error" in result
      ? { error: result.error }
      : {
          invoice: result.data?.data.invoices.find(
            ({ _id }) => _id === invoice._id
          ),
        };
  };
  const store = async (): Promise<boolean> => {
    if (!isDirty) return true;
    setProblem(null);
    setIsLoading(true);
    const { error, invoice: saved } = await (onStore ?? storeAtProject)(
      invoice.revision,
      form
    );
    setIsLoading(false);
    if (error) {
      setProblem(problemOf(error));
      return false;
    }
    if (saved) setForm(formOf(saved.content));
    setIsSaved(true);
    onDirty(false);
    return true;
  };

  return (
    <div className="flex flex-col gap-4">
      <Card title="Kopf der Rechnung">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <TextField
            className="sm:col-span-2"
            label="Titel"
            value={form.title}
            maxLength={INVOICE_LIMITS.title}
            error={errors.title}
            onChange={(title) => set({ title })}
          />
          <TextField
            className="sm:col-span-2"
            label="Name und Adresse des Kunden"
            rows={4}
            value={form.recipient}
            maxLength={INVOICE_LIMITS.recipient}
            error={errors.recipient}
            onChange={(recipient) => set({ recipient })}
          />
          <SelectField
            label="Kunde"
            options={CUSTOMER_TYPES}
            value={form.customerType}
            onChange={(type) => set({ customerType: type as CustomerType })}
          />
          <TextField
            label="UID-Nummer des Kunden"
            help="Nötig bei Reverse Charge und bei Firmen über 10.000 €."
            value={form.customerUid}
            maxLength={20}
            error={errors.customerUid}
            onChange={(customerUid) => set({ customerUid })}
          />
          <TextField
            label="Leistung von"
            type="date"
            value={form.serviceFrom}
            error={errors.serviceFrom}
            onChange={(serviceFrom) => set({ serviceFrom })}
          />
          <TextField
            label="Leistung bis"
            type="date"
            value={form.serviceTo}
            error={errors.serviceTo}
            onChange={(serviceTo) => set({ serviceTo })}
          />
          <TextField
            label="Zahlungsziel"
            numeric
            unit="Tage"
            value={form.paymentDays}
            error={errors.paymentDays}
            onChange={(paymentDays) => set({ paymentDays })}
          />
          <TextField
            label="Zu Angebot"
            value={form.offerNumber}
            maxLength={INVOICE_LIMITS.offerNumber}
            error={errors.offerNumber}
            onChange={(offerNumber) => set({ offerNumber })}
          />
        </div>
      </Card>

      <Card title="Zeilen">
        <ul className="divide-y divide-gray-100">
          {form.lines.map((line, index) => (
            <LineItem
              key={line.id}
              line={line}
              place={`lines.${index}`}
              errors={errors}
              isOpen={open === line.id}
              onToggle={() => setOpen(open === line.id ? null : line.id)}
              onChange={(change) => setLine(line.id, change)}
              onRemove={() =>
                set({ lines: form.lines.filter(({ id }) => id !== line.id) })
              }
            />
          ))}
        </ul>
        {!form.lines.length && (
          <p className="text-sm text-gray-600">Noch keine Zeilen.</p>
        )}
        <ProblemText className="mt-2">{errors.lines}</ProblemText>
        <ActionButton
          className="mt-2"
          icon={Plus}
          onClick={() => {
            const line = newInvoiceLine();
            set({ lines: [...form.lines, line] });
            setOpen(line.id);
          }}
        >
          Zeile dazu
        </ActionButton>
        {sums && form.lines.length > 0 && (
          <div className="mt-4">
            <InvoiceSums totals={sums.sum} tax={form.tax} label="Gesamt" />
          </div>
        )}
      </Card>

      {isLastInvoice(invoice.content.kind) && (
        <Card title="Schon verrechnet">
          <p className="text-sm text-gray-600">
            Anzahlungen und Teilrechnungen werden hier abgezogen, samt Steuer.
          </p>
          <ul className="divide-y divide-gray-100">
            {form.deductions.map((entry, index) => (
              <DeductionItem
                key={entry.id}
                entry={entry}
                place={`deductions.${index}`}
                errors={errors}
                onChange={(change) =>
                  set({
                    deductions: form.deductions.map((other) =>
                      other.id === entry.id ? { ...other, ...change } : other
                    ),
                  })
                }
                onRemove={() =>
                  set({
                    deductions: form.deductions.filter(
                      ({ id }) => id !== entry.id
                    ),
                  })
                }
              />
            ))}
          </ul>
          <ActionButton
            className="mt-2"
            icon={Plus}
            onClick={() =>
              set({ deductions: [...form.deductions, newDeduction()] })
            }
          >
            Abzug von Hand
          </ActionButton>
          {sums && form.deductions.length > 0 && (
            <div className="mt-4">
              <InvoiceSums
                totals={sums.due}
                tax={form.tax}
                label="Offener Betrag"
              />
            </div>
          )}
        </Card>
      )}

      <Card title="Steuer und Texte">
        <div className="grid gap-3">
          <TaxFields
            tax={form.tax}
            error={errors.tax}
            paper="der Rechnung"
            onChange={(tax) => set({ tax })}
          />
          <TextField
            label="Text vor den Zeilen"
            rows={3}
            value={form.intro}
            maxLength={INVOICE_LIMITS.text}
            error={errors.intro}
            onChange={(intro) => set({ intro })}
          />
          <TextField
            label="Text nach den Zeilen"
            rows={3}
            value={form.note}
            maxLength={INVOICE_LIMITS.text}
            error={errors.note}
            onChange={(note) => set({ note })}
          />
        </div>
      </Card>

      <div className="flex flex-col gap-3">
        <ProblemText>{problem?.message}</ProblemText>
        <div className="flex flex-wrap items-center gap-2">
          <ActionButton
            variant="primary"
            icon={Eye}
            className="max-sm:w-full"
            isBusy={isLoading}
            onClick={async () => {
              if (await store()) onCheck();
            }}
          >
            {checkLabel}
          </ActionButton>
          <ActionButton
            className="max-sm:w-full"
            disabled={isLoading || !isDirty}
            onClick={store}
          >
            Speichern
          </ActionButton>
          <span role="status" className="text-sm text-gray-600">
            {isSaved && !isDirty ? "Gespeichert" : ""}
          </span>
        </div>
      </div>
    </div>
  );
};

export default InvoiceEditor;
