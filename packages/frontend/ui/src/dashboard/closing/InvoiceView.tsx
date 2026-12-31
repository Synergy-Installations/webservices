import {
  dueDay,
  Invoice,
  INVOICE_KINDS,
  invoiceLineNet,
  invoiceName,
  invoiceTotals,
  lineWords,
  servicePeriod,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  formatCents,
  Tax,
  Totals,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useT } from "../shared/language/useT";
import { ourWords } from "@com.synergy/frontend-backend-dashboard/language/translate";

/** Sums of an invoice: with 0 % there is no line for the tax. */
export const InvoiceSums = ({
  totals,
  tax,
  label,
}: {
  totals: Totals;
  tax: Tax;
  label: string;
}) => {
  const t = useT();
  return (
    <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm text-gray-900">
      {(tax.rate !== 0 || totals.taxCents !== 0) && (
        <>
          <dt>{t("Netto")}</dt>
          <dd className="text-right">{formatCents(totals.netCents)}</dd>
          <dt>{t(`Umsatzsteuer${tax.rate ? ` ${tax.rate} %` : ""}`)}</dt>
          <dd className="text-right">{formatCents(totals.taxCents)}</dd>
        </>
      )}
      <dt className="border-t border-gray-200 pt-1 text-base font-semibold">
        {label}
      </dt>
      <dd className="border-t border-gray-200 pt-1 text-right text-base font-semibold">
        {formatCents(totals.grossCents)}
      </dd>
    </dl>
  );
};

/** What stands on the paper, for reading on the page. */
export const InvoiceView = ({ invoice }: { invoice: Invoice }) => {
  const t = useT();
  const { content, issuedOn, cancels } = invoice;
  const totals = invoiceTotals(content);
  const period = servicePeriod(content);
  return (
    <article className="flex flex-col gap-5 text-sm text-gray-900">
      <header>
        <h2 className="break-words text-xl font-bold">
          {invoiceName(invoice, t)}
        </h2>
        <p className="mt-1 break-words text-gray-600">
          {[
            content.title,
            issuedOn && t(`vom ${formatDay(issuedOn)}`),
            content.offerNumber && t(`zu Angebot ${content.offerNumber}`),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-3 whitespace-pre-line break-words">
          {content.recipient || t("Kein Empfänger eingetragen")}
        </p>
        {content.customerUid && <p>{t(`UID: ${content.customerUid}`)}</p>}
        {period && <p className="mt-2">{t(`Leistungszeitraum: ${period}`)}</p>}
      </header>
      {cancels && (
        <p>
          {t(
            `Hebt die Rechnung ${cancels.number} vom ${formatDay(cancels.day)} auf. Grund: ${cancels.reason}`
          )}
        </p>
      )}
      {content.intro && (
        <p className="whitespace-pre-line break-words">{content.intro}</p>
      )}
      <ol className="divide-y divide-gray-100 border-y border-gray-200">
        {content.lines.map((line) => {
          const net = invoiceLineNet(line);
          return (
            <li
              key={line.id}
              className="flex flex-wrap items-start justify-between gap-x-4 py-2.5"
            >
              <span className="min-w-0 flex-1 basis-52 break-words">
                <span className="whitespace-pre-line">{line.description}</span>
                {line.detail && (
                  <span className="block text-gray-600">{line.detail}</span>
                )}
                <span className="block text-gray-600">
                  {lineWords(line, t)}
                </span>
              </span>
              <span className="font-medium">
                {net === null ? t("Preis fehlt") : formatCents(net)}
              </span>
            </li>
          );
        })}
      </ol>
      <InvoiceSums totals={totals.sum} tax={content.tax} label={t("Gesamt")} />
      {content.deductions.length > 0 && (
        <section>
          <h3 className="font-semibold">{t("Schon verrechnet")}</h3>
          <ul className="mt-1 divide-y divide-gray-100">
            {content.deductions.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap justify-between gap-x-4 py-2"
              >
                <span className="min-w-0 break-words">
                  {ourWords(entry.label, INVOICE_KINDS, t)} {entry.number}
                  {entry.day && t(` vom ${formatDay(entry.day)}`)}
                </span>
                <span>
                  {formatCents(entry.netCents + entry.taxCents)}
                  {entry.taxCents !== 0 &&
                    t(`, davon USt ${formatCents(entry.taxCents)}`)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2">
            <InvoiceSums
              totals={totals.due}
              tax={content.tax}
              label={t("Offener Betrag")}
            />
          </div>
        </section>
      )}
      {content.tax.rate === 0 && <p>{t(content.tax.reason)}</p>}
      {content.note && (
        <p className="whitespace-pre-line break-words">{content.note}</p>
      )}
      {content.kind !== "cancellation" && (
        <p className="text-gray-600">
          {t(
            issuedOn
              ? `Zu zahlen bis ${formatDay(dueDay(issuedOn, content.paymentDays))}`
              : `Zu zahlen innerhalb von ${content.paymentDays} Tagen`
          )}
        </p>
      )}
    </article>
  );
};

export default InvoiceView;
