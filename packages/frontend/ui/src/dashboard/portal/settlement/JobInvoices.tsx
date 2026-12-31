"use client";

import { Download, FilePlus2 } from "lucide-react";
import { useState } from "react";
import {
  type JobInvoice,
  type JobInvoices as JobInvoicesView,
  useDeleteJobInvoiceMutation,
  useGetJobInvoicesQuery,
  useRunJobInvoiceActionMutation,
  useSaveJobInvoiceMutation,
  useStartJobInvoiceMutation,
} from "@com.synergy/frontend-backend-dashboard/api/settlements";
import {
  INVOICE_LIMITS,
  invoiceFilename,
  invoiceHints,
  invoiceName,
  invoiceProblems,
  invoiceTotals,
  isIssued,
  isValidInvoice,
  seriesProblems,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { INCOMING_STATES } from "@com.synergy/frontend-backend-dashboard/portal/settlement";
import { InvoiceEditor } from "../../closing/InvoiceEditor";
import { InvoiceView } from "../../closing/InvoiceView";
import {
  ActionButton,
  Hint,
  ProblemText,
  Question,
  QueryState,
  TextField,
} from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { useDownload } from "../../shared/files/useDownload";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { AssignmentNotes } from "../guests/AssignmentNotes";
import { useT } from "../../shared/language/useT";

const badgeOf = (invoice: JobInvoice) => {
  if (!isIssued(invoice)) return { name: "Entwurf", tone: "neutral" } as const;
  if (invoice.cancels) return { name: "Storno", tone: "neutral" } as const;
  if (invoice.cancelledBy) return INCOMING_STATES.cancelled;
  if (invoice.arrival) return INCOMING_STATES[invoice.arrival.state];
  return { name: "Nicht angekommen", tone: "warning" } as const;
};

const OpenInvoice = ({
  jobId,
  owner,
  invoice,
  data,
  onClose,
}: {
  jobId: string;
  owner: string;
  invoice: JobInvoice;
  data: JobInvoicesView;
  onClose: () => void;
}) => {
  const t = useT();
  const issued = isIssued(invoice);
  const [isChecking, setIsChecking] = useState(false);
  const [asking, setAsking] = useState<"delete" | "cancel" | null>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [save] = useSaveJobInvoiceMutation();
  const [remove, removing] = useDeleteJobInvoiceMutation();
  const [run, { isLoading }] = useRunJobInvoiceActionMutation();
  const pdf = useDownload(
    "Das PDF ließ sich nicht laden. Bitte gleich noch einmal versuchen."
  );
  const key = { jobId, invoiceId: invoice._id };
  const act = async (call: Promise<{ error?: unknown }>) => {
    setProblem(null);
    const { error } = await call;
    if (error) {
      setProblem(settingsProblem(error).message);
      return false;
    }
    setAsking(null);
    setText("");
    return true;
  };

  if (!issued && !isChecking) {
    return (
      <div className="flex flex-col gap-4">
        <InvoiceEditor
          submitId={jobId}
          invoice={invoice}
          checkLabel={t("Ansehen und senden")}
          onStore={async (revision, content) => {
            const result = await save({ ...key, revision, content });
            return "error" in result
              ? { error: result.error }
              : {
                  invoice: result.data?.data.invoices.find(
                    ({ _id }) => _id === invoice._id
                  ),
                };
          }}
          onDirty={() => {}}
          onCheck={() => setIsChecking(true)}
        />
        {asking === "delete" ? (
          <Question
            confirm={t("Löschen")}
            variant="danger"
            isBusy={removing.isLoading}
            onConfirm={async () => {
              if (await act(remove(key))) onClose();
            }}
            onCancel={() => setAsking(null)}
          >
            {t("Diesen Entwurf löschen?")}
          </Question>
        ) : (
          <div className="flex flex-wrap gap-2">
            <ActionButton variant="flush" onClick={onClose}>
              {t("Schließen")}
            </ActionButton>
            <ActionButton variant="quiet" onClick={() => setAsking("delete")}>
              {t("Entwurf löschen")}
            </ActionButton>
          </div>
        )}
        <ProblemText>{t(problem)}</ProblemText>
      </div>
    );
  }

  const problems = issued
    ? []
    : [
        ...seriesProblems(invoice, data.invoices),
        ...invoiceProblems(invoice.content, data.issuer),
      ];
  const hints = issued ? [] : invoiceHints(invoice.content, data.issuer);
  const { arrival } = invoice;
  return (
    <div className="flex flex-col gap-4">
      <section
        aria-label={t("Rechnung")}
        className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6"
      >
        <InvoiceView invoice={invoice} />
      </section>
      {arrival && (
        <AssignmentNotes notes={arrival.notes} side="guest" other={owner} />
      )}
      {arrival?.paidOn && (
        <p className="text-sm text-gray-900">
          {t(`Bezahlt am ${formatDay(arrival.paidOn)}.`)}
        </p>
      )}
      {problems.length > 0 && (
        <Hint title={t("Vorher noch zu tun")}>
          <ul className="ml-5 list-disc">
            {problems.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </Hint>
      )}
      {hints.length > 0 && (
        <ul className="ml-5 list-disc text-sm text-gray-600">
          {hints.map((entry) => (
            <li key={entry}>{entry}</li>
          ))}
        </ul>
      )}
      {arrival?.state === "asked" && (
        <div className="space-y-3">
          <TextField
            label={t(`Ihre Antwort an ${owner}`)}
            rows={3}
            value={text}
            onChange={setText}
          />
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            onClick={() =>
              act(run({ ...key, body: { action: "answer", text } }))
            }
          >
            {t("Antwort senden")}
          </ActionButton>
        </div>
      )}
      {asking === "cancel" && (
        <Question
          confirm={t("Stornieren")}
          variant="danger"
          isBusy={isLoading}
          onConfirm={() =>
            act(run({ ...key, body: { action: "cancel", reason: text } }))
          }
          onCancel={() => setAsking(null)}
        >
          <p>
            {t(
              `Es entsteht eine Stornorechnung mit eigener Nummer. Danach können Sie eine neue Rechnung schreiben. ${owner} bekommt eine Nachricht.`
            )}
          </p>
          <TextField
            className="mt-3"
            label={t("Grund, steht auf der Stornorechnung")}
            value={text}
            maxLength={INVOICE_LIMITS.reason}
            onChange={setText}
          />
        </Question>
      )}
      <ProblemText>{t(problem ?? pdf.problem)}</ProblemText>
      <div className="flex flex-wrap items-center gap-2">
        {(!issued || invoice.isStuck) && (
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            disabled={problems.length > 0}
            onClick={() =>
              act(
                run({
                  ...key,
                  body: { action: "send", revision: invoice.revision },
                })
              )
            }
          >
            {t(issued ? "Noch einmal senden" : `An ${owner} senden`)}
          </ActionButton>
        )}
        {!issued && (
          <ActionButton onClick={() => setIsChecking(false)}>
            {t("Weiter bearbeiten")}
          </ActionButton>
        )}
        <ActionButton
          icon={Download}
          isBusy={pdf.isBusy}
          onClick={() =>
            pdf.open(
              `/api/dashboard/jobs/${jobId}/invoices/${invoice._id}/pdf`,
              invoiceFilename(invoice)
            )
          }
        >
          {t("PDF")}
        </ActionButton>
        {issued && isValidInvoice(invoice) && asking === null && (
          <ActionButton variant="quiet" onClick={() => setAsking("cancel")}>
            {t("Stornieren")}
          </ActionButton>
        )}
        <ActionButton variant="quiet" onClick={onClose}>
          {t("Schließen")}
        </ActionButton>
      </div>
      {!issued && (
        <p className="text-sm text-gray-600">
          {t(
            "Mit dem Senden bekommt die Rechnung ihre Nummer und lässt sich nicht mehr ändern."
          )}
        </p>
      )}
    </div>
  );
};

/** „Abrechnung“ of a job, for the company that did it. */
export const JobInvoices = ({
  jobId,
  owner,
}: {
  jobId: string;
  owner: string;
}) => {
  const t = useT();
  const query = useGetJobInvoicesQuery(jobId);
  const [start, starting] = useStartJobInvoiceMutation();
  const [openId, setOpenId] = useState<string | null>(null);
  const data = query.data?.data;
  if (!data) {
    return (
      <QueryState
        query={query}
        failed={t("Die Rechnungen konnten nicht geladen werden.")}
      />
    );
  }
  const { invoices, isOpen } = data;
  const open = invoices.find(({ _id }) => _id === openId);
  if (open) {
    return (
      <OpenInvoice
        key={open._id}
        jobId={jobId}
        owner={owner}
        invoice={open}
        data={data}
        onClose={() => setOpenId(null)}
      />
    );
  }
  const create = async (kind: "full" | "partial") => {
    const result = await start({ jobId, kind });
    if (!("error" in result)) setOpenId(result.data?.data.openId ?? null);
  };
  return (
    <div>
      {invoices.length > 0 && (
        <ul className="divide-y divide-gray-200">
          {invoices.map((invoice) => {
            const { name, tone } = badgeOf(invoice);
            return (
              <li key={invoice._id}>
                <button
                  type="button"
                  onClick={() => setOpenId(invoice._id)}
                  className="flex min-h-[48px] w-full flex-wrap items-center justify-between gap-2 py-2 text-left text-sm hover:bg-gray-50"
                >
                  <span className="font-medium text-gray-900">
                    {t(invoiceName(invoice))}
                  </span>
                  <span className="flex items-center gap-2">
                    {formatCents(invoiceTotals(invoice.content).due.grossCents)}
                    <StatusBadge tone={tone}>{t(name)}</StatusBadge>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {isOpen ? (
        <>
          {!invoices.length && (
            <p className="text-sm text-gray-600">
              {t(
                "Stunden, geprüfte Zusatzleistungen und der vereinbarte Betrag stehen schon im Entwurf."
              )}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <ActionButton
              icon={FilePlus2}
              isBusy={starting.isLoading}
              onClick={() => create("full")}
            >
              {t("Rechnung schreiben")}
            </ActionButton>
            <ActionButton
              variant="quiet"
              disabled={starting.isLoading}
              onClick={() => create("partial")}
            >
              {t("Teilrechnung")}
            </ActionButton>
          </div>
        </>
      ) : (
        <p className="mt-2 text-sm text-gray-600">
          {t(`${owner} nimmt hier gerade keine Rechnungen an.`)}
        </p>
      )}
      <ProblemText className="mt-2">
        {t(starting.error && settingsProblem(starting.error).message)}
      </ProblemText>
    </div>
  );
};

export default JobInvoices;
