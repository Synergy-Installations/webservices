"use client";

import { Download, ReceiptText } from "lucide-react";
import { useState } from "react";
import {
  type IncomingInvoices,
  type IncomingInvoiceView,
  useGetIncomingInvoicesQuery,
  useMoveIncomingInvoiceMutation,
} from "@com.synergy/frontend-backend-dashboard/api/settlements";
import {
  type Invoice,
  invoiceTotals,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  INCOMING_STATES,
  incomingActions,
} from "@com.synergy/frontend-backend-dashboard/portal/settlement";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { InvoiceView } from "../../closing/InvoiceView";
import {
  ActionButton,
  ProblemText,
  QueryState,
  TextField,
} from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { useDownload } from "../../shared/files/useDownload";
import { Card } from "../../shared/page/Card";
import { linkClasses } from "../../shared/page/classes";
import { EmptyState } from "../../shared/page/EmptyState";
import { PageShell } from "../../shared/page/PageShell";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { AssignmentNotes } from "../guests/AssignmentNotes";
import { useT } from "../../shared/language/useT";

const Actions = ({
  invoice,
  mayRelease,
}: Pick<IncomingInvoices, "mayRelease"> & {
  invoice: IncomingInvoiceView;
}) => {
  const t = useT();
  const [move, { isLoading, error }] = useMoveIncomingInvoiceMutation();
  const [asking, setAsking] = useState<"ask" | "pay" | null>(null);
  const [text, setText] = useState("");
  const [paidOn, setPaidOn] = useState(todayInVienna);
  const pdf = useDownload(
    "Das PDF ließ sich nicht laden. Bitte gleich noch einmal versuchen."
  );
  const possible = incomingActions("owner", invoice.state).filter(
    (action) => action === "ask" || mayRelease
  );
  const problem = error ? settingsProblem(error) : null;
  const run = async (
    body: Parameters<typeof move>[0]["body"]
  ): Promise<void> => {
    const result = await move({ id: invoice.id, body });
    if (!("error" in result)) {
      setAsking(null);
      setText("");
    }
  };
  if (asking) {
    return (
      <div className="space-y-3">
        {asking === "ask" ? (
          <TextField
            label={t(`Ihre Frage an ${invoice.company}`)}
            rows={3}
            autoFocus
            value={text}
            error={problem?.fields.text}
            onChange={setText}
          />
        ) : (
          <TextField
            label={t("Bezahlt am")}
            type="date"
            value={paidOn}
            error={problem?.fields.paidOn}
            onChange={setPaidOn}
          />
        )}
        <ProblemText>{t(problem?.message)}</ProblemText>
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            onClick={() =>
              run(
                asking === "ask"
                  ? { action: "ask", text }
                  : { action: "pay", paidOn }
              )
            }
          >
            {t(asking === "ask" ? "Frage senden" : "Als bezahlt eintragen")}
          </ActionButton>
          <ActionButton disabled={isLoading} onClick={() => setAsking(null)}>
            {t("Abbrechen")}
          </ActionButton>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <ProblemText>{t(problem?.message ?? pdf.problem)}</ProblemText>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {possible.includes("approve") && (
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            onClick={() => run({ action: "approve" })}
          >
            {t("Freigeben")}
          </ActionButton>
        )}
        {possible.includes("pay") && (
          <ActionButton variant="primary" onClick={() => setAsking("pay")}>
            {t("Als bezahlt eintragen")}
          </ActionButton>
        )}
        {possible.includes("ask") && (
          <ActionButton onClick={() => setAsking("ask")}>
            {t("Rückfrage stellen")}
          </ActionButton>
        )}
        <ActionButton
          variant="quiet"
          icon={Download}
          isBusy={pdf.isBusy}
          onClick={() =>
            pdf.open(
              `/api/dashboard/incoming-invoices/${invoice.id}/pdf`,
              `${invoice.company} ${invoice.number}.pdf`
            )
          }
        >
          {t("PDF")}
        </ActionButton>
      </div>
    </div>
  );
};

/** What `InvoiceView` shows of an invoice that arrived. */
const paper = (invoice: IncomingInvoiceView): Invoice =>
  ({
    ...invoice,
    _id: invoice.id,
    cancels: null,
    cancelledBy: null,
    release: { state: "released" },
  }) as unknown as Invoice;

const Row = ({
  invoice,
  ...rights
}: Pick<IncomingInvoices, "mayRelease"> & {
  invoice: IncomingInvoiceView;
}) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const { name, tone } = INCOMING_STATES[invoice.state];
  const isLate =
    invoice.dueOn < todayInVienna() &&
    !["paid", "cancelled"].includes(invoice.state);
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className={`min-w-0 break-words text-left font-semibold ${linkClasses}`}
        >
          {invoice.company} · {invoice.number}
        </button>
        <span className="flex items-center gap-2">
          <span className="font-semibold text-gray-900">
            {formatCents(invoiceTotals(invoice.content).due.grossCents)}
          </span>
          <StatusBadge tone={tone}>{t(name)}</StatusBadge>
        </span>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        <Link
          href={`/dashboard/submits/${invoice.submitId}`}
          className={linkClasses}
        >
          {invoice.project}
        </Link>{" "}
        ·{" "}
        {t(
          invoice.paidOn
            ? `bezahlt am ${formatDay(invoice.paidOn)}`
            : invoice.cancelledBy
              ? `storniert mit ${invoice.cancelledBy}`
              : `fällig am ${formatDay(invoice.dueOn)}`
        )}
        {isLate && (
          <span className="font-medium text-red-700"> {t("· überfällig")}</span>
        )}
      </p>
      <AssignmentNotes
        notes={invoice.notes}
        side="owner"
        other={invoice.company}
      />
      {isOpen && (
        <div className="mt-3 flex flex-col gap-4">
          <section
            aria-label={t("Rechnung")}
            className="rounded-xl border border-gray-200 p-4 sm:p-6"
          >
            <InvoiceView invoice={paper(invoice)} />
          </section>
          <Actions invoice={invoice} {...rights} />
        </div>
      )}
    </li>
  );
};

/** „Eingangsrechnungen“ of Subfirmen: check, ask, release, paid. */
export const IncomingInvoicesPage = () => {
  const t = useT();
  const query = useGetIncomingInvoicesQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const data = query.data?.data;
  const isOpenState = ({ state }: IncomingInvoiceView) =>
    ["received", "asked", "approved"].includes(state);
  const groups = [
    { title: t("Offen"), invoices: data?.invoices.filter(isOpenState) ?? [] },
    {
      title: t("Erledigt"),
      invoices: data?.invoices.filter((entry) => !isOpenState(entry)) ?? [],
    },
  ].filter(({ invoices }) => invoices.length);
  return (
    <PageShell
      title={t("Eingangsrechnungen")}
      intro={t("Rechnungen Ihrer Subfirmen. Überwiesen wird hier nichts.")}
    >
      {!data ? (
        <QueryState
          query={query}
          failed={t("Die Rechnungen konnten nicht geladen werden.")}
        />
      ) : !groups.length ? (
        <EmptyState icon={ReceiptText} title={t("Noch keine Rechnungen")}>
          {t(
            "Wenn eine Subfirma ihre Rechnung im Dashboard schickt, steht sie hier."
          )}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {groups.map(({ title, invoices }) => (
            <Card key={title} title={t(title)}>
              <ul className="divide-y divide-gray-200">
                {invoices.map((invoice) => (
                  <Row
                    key={invoice.id}
                    invoice={invoice}
                    mayRelease={data.mayRelease}
                  />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  );
};

export default IncomingInvoicesPage;
