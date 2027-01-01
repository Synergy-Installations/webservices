import { ArrowLeft, Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import {
  InvoicesView,
  useCreateInvoiceMutation,
  useDeleteInvoiceMutation,
  useExportInvoiceMutation,
  useRunInvoiceActionMutation,
} from "@com.synergy/frontend-backend-dashboard/api/invoice";
import {
  Invoice,
  INVOICE_LIMITS,
  invoiceFilename,
  invoiceHints,
  invoiceProblems,
  isIssued,
  isLastInvoice,
  isValidInvoice,
  ONLY_AN_ENTRY,
  seriesProblems,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import type { AccountsView } from "@com.synergy/frontend-backend-dashboard/api/payments";
import {
  ActionButton,
  Hint,
  MoreMenu,
  ProblemText,
  Question,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { saveBlob, useDownload } from "../shared/files/useDownload";
import { Card } from "../shared/page/Card";
import { InvoiceEditor } from "./InvoiceEditor";
import { InvoiceMoney } from "./InvoiceMoney";
import { InvoiceBadge } from "./InvoicesCard";
import { InvoiceView } from "./InvoiceView";
import { useT } from "../shared/language/useT";

type Asking = "leave" | "delete" | "release" | "cancel" | null;

/** One invoice: the draft to work on, the check before the release, the paper. */
export const InvoiceDetail = ({
  submitId,
  invoice,
  data,
  accounts,
  isClosed,
  onOpen,
  onClose,
}: {
  submitId: string;
  invoice: Invoice;
  data: InvoicesView;
  /** Sending and payments, while one of them is switched on. */
  accounts?: AccountsView;
  /** The project is closed; the last invoice needs that. */
  isClosed: boolean;
  onOpen: (invoiceId: string) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const { invoices, issuer, mayRelease, mayWrite } = data;
  const issued = isIssued(invoice);
  const [isChecking, setIsChecking] = useState(!mayWrite);
  const [isDirty, setIsDirty] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [run, running] = useRunInvoiceActionMutation();
  const [remove, removing] = useDeleteInvoiceMutation();
  const [correct, correcting] = useCreateInvoiceMutation();
  const [exportFiles, exporting] = useExportInvoiceMutation();
  const pdf = useDownload(
    "Das PDF ließ sich nicht laden. Bitte gleich noch einmal versuchen."
  );
  const key = { submitId, invoiceId: invoice._id };
  const isEditing = !issued && !isChecking;
  const isLast = isLastInvoice(invoice.content.kind);

  const problems = issued
    ? []
    : [
        ...(isLast && !isClosed
          ? [t("Das Projekt ist noch nicht abgeschlossen.")]
          : []),
        ...seriesProblems(invoice, invoices),
        ...invoiceProblems(invoice.content, issuer),
      ];
  const hints = issued ? [] : invoiceHints(invoice.content, issuer);
  const isReplaced = invoices.some(
    (other) => isValidInvoice(other) && isLastInvoice(other.content.kind)
  );

  /** Runs something; the sentence stays on the page if it was refused. */
  const act = async <T,>(
    call: Promise<{ data?: T; error?: unknown }>
  ): Promise<T | null> => {
    setProblem(null);
    const result = await call;
    if (result.error || !result.data) {
      setProblem(problemOf(result.error).message);
      return null;
    }
    setAsking(null);
    return result.data;
  };
  const savePdf = () =>
    pdf.open(
      `/api/dashboard/submits/${submitId}/invoices/${invoice._id}/pdf`,
      invoiceFilename(invoice)
    );
  const saveExport = async () => {
    const answer = await act(exportFiles({ ...key, format: "csv" }));
    answer?.data.forEach((file) =>
      saveBlob(new Blob([file.content], { type: file.type }), file.name)
    );
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ActionButton
          variant="flush"
          icon={ArrowLeft}
          onClick={() => {
            if (isEditing && isDirty) setAsking("leave");
            else if (!issued && isChecking && mayWrite) setIsChecking(false);
            else onClose();
          }}
        >
          {t(
            !issued && isChecking && mayWrite
              ? "Weiter bearbeiten"
              : "Zurück zum Abschluss"
          )}
        </ActionButton>
        <span className="flex items-center gap-2">
          <InvoiceBadge invoice={invoice} />
          {((!issued && mayWrite) ||
            (isValidInvoice(invoice) && !invoice.isImported && mayRelease)) && (
            <MoreMenu
              about={t("dieser Rechnung")}
              actions={[
                !issued && {
                  label: t("Entwurf löschen"),
                  isDanger: true,
                  onClick: () => setAsking("delete"),
                },
                issued && {
                  label: t("Stornieren"),
                  isDanger: true,
                  onClick: () => setAsking("cancel"),
                },
              ]}
            />
          )}
        </span>
      </div>

      {asking === "leave" && (
        <Question
          confirm={t("Ohne Speichern zurück")}
          variant="danger"
          onConfirm={onClose}
          onCancel={() => setAsking(null)}
        >
          {t("Sie haben etwas geändert und noch nicht gespeichert.")}
        </Question>
      )}
      {asking === "delete" && (
        <Question
          confirm={t("Löschen")}
          variant="danger"
          isBusy={removing.isLoading}
          onConfirm={async () => {
            if (await act(remove(key))) onClose();
          }}
          onCancel={() => setAsking(null)}
        >
          {t(
            "Diesen Entwurf löschen? Eine Nummer hat er noch nicht, es entsteht also keine Lücke."
          )}
        </Question>
      )}
      {asking === "cancel" && (
        <Question
          confirm={t("Stornieren")}
          variant="danger"
          isBusy={running.isLoading}
          onConfirm={async () => {
            const answer = await act(run({ ...key, action: "cancel", reason }));
            if (answer?.data.openId) onOpen(answer.data.openId);
          }}
          onCancel={() => setAsking(null)}
        >
          <p>
            {t(
              `Die Rechnung ${invoice.number ?? ""} bleibt, wie sie ist. Dazu entsteht eine Stornorechnung mit eigener Nummer, die sie aufhebt. Danach können Sie eine neue Rechnung schreiben.`
            )}
          </p>
          <TextField
            className="mt-3"
            label={t("Grund, steht auf der Stornorechnung")}
            value={reason}
            maxLength={INVOICE_LIMITS.reason}
            onChange={setReason}
          />
        </Question>
      )}

      {isEditing ? (
        <InvoiceEditor
          submitId={submitId}
          invoice={invoice}
          onDirty={setIsDirty}
          onCheck={() => setIsChecking(true)}
        />
      ) : (
        <>
          <section
            aria-label={t("Rechnung")}
            className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6"
          >
            <InvoiceView invoice={invoice} />
          </section>
          {!issued && (
            <Card title={t("Freigeben")} highlight>
              <div className="flex flex-col gap-4">
                {problems.length > 0 && (
                  <Hint title={t("Vorher noch zu tun")}>
                    <ul className="ml-5 list-disc">
                      {problems.map((text) => (
                        <li key={text}>{t(text)}</li>
                      ))}
                    </ul>
                  </Hint>
                )}
                {hints.length > 0 && (
                  <ul className="ml-5 list-disc text-sm text-gray-600">
                    {hints.map((text) => (
                      <li key={text}>{t(text)}</li>
                    ))}
                  </ul>
                )}
                {asking === "release" ? (
                  <Question
                    confirm={t("Freigeben")}
                    variant="primary"
                    isBusy={running.isLoading}
                    onConfirm={() =>
                      act(
                        run({
                          ...key,
                          action: "release",
                          revision: invoice.revision,
                        })
                      )
                    }
                    onCancel={() => setAsking(null)}
                  >
                    {t(
                      `Die Rechnung bekommt jetzt ihre Nummer und das heutige Datum. Danach lässt sie sich nicht mehr ändern, nur stornieren. An den Kunden geht nichts von selbst${accounts?.sends ? ", das machen Sie danach" : ""}.`
                    )}
                  </Question>
                ) : (
                  <>
                    {!mayRelease && (
                      <Hint>
                        {t(
                          "Freigeben darf nur, wer das Recht „Angebote, Rechnungen und Unterlagen freigeben“ hat. Der Entwurf ist gespeichert."
                        )}
                      </Hint>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {mayRelease && (
                        <ActionButton
                          variant="primary"
                          disabled={problems.length > 0}
                          onClick={() => setAsking("release")}
                        >
                          {t("Rechnung freigeben")}
                        </ActionButton>
                      )}
                      <ActionButton
                        variant="quiet"
                        icon={Download}
                        isBusy={pdf.isBusy}
                        onClick={savePdf}
                      >
                        {t("Entwurf als PDF")}
                      </ActionButton>
                    </div>
                  </>
                )}
              </div>
            </Card>
          )}
          {issued && accounts && (
            <InvoiceMoney invoice={invoice} view={accounts} />
          )}
          {invoice.isImported && (
            <p className="text-sm text-gray-600">{t(ONLY_AN_ENTRY)}</p>
          )}
          {issued && !invoice.isImported && (
            <div className="flex flex-wrap gap-2">
              <ActionButton
                variant={accounts ? "secondary" : "primary"}
                icon={Download}
                className="max-sm:w-full"
                isBusy={pdf.isBusy}
                onClick={savePdf}
              >
                {t("PDF speichern")}
              </ActionButton>
              <ActionButton
                icon={FileSpreadsheet}
                className="max-sm:w-full"
                isBusy={exporting.isLoading}
                onClick={saveExport}
              >
                {t("Für Excel (2 CSV-Dateien)")}
              </ActionButton>
              {invoice.cancelledBy && mayWrite && !isReplaced && (
                <ActionButton
                  className="max-sm:w-full"
                  isBusy={correcting.isLoading}
                  onClick={async () => {
                    const answer = await act(
                      correct({
                        submitId,
                        from: "correct",
                        invoiceId: invoice._id,
                      })
                    );
                    if (answer?.data.openId) onOpen(answer.data.openId);
                  }}
                >
                  {t("Neue Rechnung daraus")}
                </ActionButton>
              )}
            </div>
          )}
          {issued && (
            <p className="text-sm text-gray-600">
              {t(
                "Freigegebene Rechnungen bleiben mindestens 7 Jahre gespeichert. Deshalb lässt sich diese Anfrage nicht mehr löschen."
              )}
            </p>
          )}
        </>
      )}
      <ProblemText>{t(problem ?? pdf.problem)}</ProblemText>
    </div>
  );
};

export default InvoiceDetail;
