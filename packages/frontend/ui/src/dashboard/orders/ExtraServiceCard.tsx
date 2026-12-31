"use client";

import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import {
  type ExtraServiceRow,
  type Typed,
  useChangeExtraServiceMutation,
  useDeleteExtraServiceMutation,
} from "@com.synergy/frontend-backend-dashboard/api/work";
import {
  EXTRA_LIMITS,
  extraHours,
  type ExtraServiceInput,
  extraStateLabel,
} from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import { hoursLabel } from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  centsToInput,
  formatCents,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { PenLine } from "lucide-react";
import { useState } from "react";
import { amountText } from "../material/materialDisplay";
import { buttonClasses } from "../shared/page/classes";
import { StatusBadge, type StatusTone } from "../shared/page/StatusBadge";
import { answerText } from "./answerText";
import { SignPanel } from "../documents/SignPanel";
import { useSignsExtraServices } from "../documents/useSignsExtraServices";
import { ConfirmRow } from "./ConfirmRow";
import { ExtraServiceForm, type ExtraPhotos } from "./ExtraServiceForm";
import { TextArea, TextField } from "./Field";
import { PhotoStrip } from "./PhotoStrip";
import { useT } from "../shared/language/useT";
import { sourceWords } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

/** „2 Personen, je 1,5 Stunden · Material: … · 10 km“ */
export const extraFacts = (
  row: ExtraServiceRow,
  t: Translate = asWritten
): string =>
  [
    row.hours > 0 &&
      t(
        row.persons === 1
          ? hoursLabel(row.hours)
          : `${row.persons} Personen, zusammen ${hoursLabel(extraHours(row))}`
      ),
    row.km > 0 && `${amountText(row.km)} km`,
    row.performedBy,
  ]
    .filter(Boolean)
    .join(" · ");

const toneOf = (row: ExtraServiceRow): StatusTone =>
  row.confirmed
    ? "success"
    : row.sharedAt
      ? "info"
      : row.state === "checked"
        ? "success"
        : "warning";

type Mode =
  | "edit"
  | "check"
  | "return"
  | "share"
  | "unshare"
  | "delete"
  | "sign";

/** One Zusatzleistung for the office and the Monteure. */
export const ExtraServiceCard = ({
  submitId,
  row,
  mayManage,
  mayPrice,
  maySign,
}: {
  submitId: string;
  row: ExtraServiceRow;
  mayManage: boolean;
  mayPrice: boolean;
  /** Hands the customer the phone to sign. */
  maySign: boolean;
}) => {
  const t = useT();
  const [change, changing] = useChangeExtraServiceMutation();
  const [remove, removing] = useDeleteExtraServiceMutation();
  const [mode, setMode] = useState<Mode | null>(null);
  const [euro, setEuro] = useState(
    row.price ? centsToInput(row.price.cents) : ""
  );
  const [assumed, setAssumed] = useState(row.price?.assumed ?? false);
  const [reason, setReason] = useState("");
  const signs = useSignsExtraServices();
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (
    next: Parameters<typeof change>[0]["change"]
  ): Promise<boolean> => {
    setProblem(null);
    const result = await change({ submitId, serviceId: row._id, change: next });
    if ("error" in result) {
      setProblem(answerText(result.error));
      return false;
    }
    setMode(null);
    return true;
  };
  const isChecked = row.state === "checked";
  const canStillChange = !row.sharedAt;

  if (mode === "edit") {
    return (
      <li className="p-3 sm:p-4">
        <ExtraServiceForm
          submitId={submitId}
          row={row}
          isSaving={changing.isLoading}
          onClose={() => setMode(null)}
          onSave={(input: Typed<ExtraServiceInput> & { photos: ExtraPhotos }) =>
            save(input)
          }
        />
        {problem && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {t(problem)}
          </p>
        )}
      </li>
    );
  }

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-sm text-gray-600">
            {formatDay(row.day)}
            {row.createdByName && t(` · eingetragen von ${row.createdByName}`)}
          </p>
          <p className="mt-0.5 whitespace-pre-line break-words font-medium text-gray-900">
            {row.what}
          </p>
          <p className="mt-0.5 break-words text-sm text-gray-700">
            {extraFacts(row, t)}
          </p>
          {row.material && (
            <p className="mt-0.5 whitespace-pre-line break-words text-sm text-gray-700">
              {t(`Material: ${row.material}`)}
            </p>
          )}
          {row.price && (
            <p className="mt-0.5 text-sm text-gray-700">
              {t(
                `Preis netto: ${formatCents(row.price.cents)}${row.price.assumed ? " (geschätzt)" : ""}`
              )}
              <span className="text-gray-500">
                {" "}
                · {sourceWords(row.price.source, t)},{" "}
                {formatDay(row.price.asOf)}
              </span>
            </p>
          )}
        </div>
        <StatusBadge tone={toneOf(row)}>
          {t(
            extraStateLabel({
              state: row.state ?? "checked",
              sharedAt: row.sharedAt,
              confirmed: row.confirmed,
            })
          )}
        </StatusBadge>
      </div>
      {row.state === "returned" && row.reason && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {t(`Es fehlt noch: ${row.reason}`)}
        </p>
      )}
      {row.confirmed && (
        <p className="text-sm text-gray-600">
          {t(
            `Vom Kunden bestätigt am ${formatDay(todayInVienna(new Date(row.confirmed.at)))}${row.confirmed.name ? ` (${row.confirmed.name})` : ""}`
          )}
        </p>
      )}
      <PhotoStrip
        submitId={submitId}
        photos={row.photos}
        urlOf={(filePath) =>
          orderFileUrl({ submitId, kind: "extra", itemId: row._id, filePath })
        }
      />

      {mode === "sign" && (
        <div className="rounded-lg border border-gray-200 p-3 sm:p-4">
          <SignPanel
            submitId={submitId}
            kind="extraService"
            itemId={row._id}
            onClose={() => setMode(null)}
            onDone={({ problems = [] }) => {
              setMode(null);
              setProblem(problems.join(" ") || null);
            }}
          />
        </div>
      )}
      {mode === "check" && (
        <ConfirmRow
          question={t(
            isChecked
              ? "Preis ändern"
              : "Stimmt das so? Dann zählt es für die Abrechnung."
          )}
          yes={t(isChecked ? "Speichern" : "Ja, geprüft")}
          isBusy={changing.isLoading}
          onNo={() => setMode(null)}
          onYes={() =>
            save({
              action: "check",
              ...(mayPrice ? { price: { euro, assumed } } : {}),
            })
          }
        >
          {mayPrice && (
            <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-2">
              <TextField
                label={t("Preis netto in Euro")}
                inputMode="decimal"
                value={euro}
                onChange={setEuro}
                hint={t("Leer lassen, wenn es noch keinen gibt.")}
              />
              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-900 sm:mb-6">
                <input
                  type="checkbox"
                  checked={assumed}
                  onChange={(event) => setAssumed(event.target.checked)}
                  className="h-5 w-5 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
                />
                {t("Nur geschätzt")}
              </label>
            </div>
          )}
        </ConfirmRow>
      )}
      {mode === "return" && (
        <ConfirmRow
          question={t("An das Montageteam zurückgeben")}
          yes={t("Zurückgeben")}
          isBusy={changing.isLoading}
          onNo={() => setMode(null)}
          onYes={() => save({ action: "return", reason })}
        >
          <TextArea
            label={t("Was fehlt noch?")}
            rows={2}
            value={reason}
            maxLength={EXTRA_LIMITS.reason}
            onChange={setReason}
            className="mt-2"
          />
        </ConfirmRow>
      )}
      {mode === "share" && (
        <ConfirmRow
          question={t(
            "Der Kunde sieht dann in seiner Übersicht: was gemacht wurde, Tag, Stunden, Material, Kilometer, wer es gemacht hat und die Fotos. Keinen Preis. Er kann es bestätigen."
          )}
          yes={t("Ja, dem Kunden zeigen")}
          isBusy={changing.isLoading}
          onNo={() => setMode(null)}
          onYes={() => save({ action: "share" })}
        />
      )}
      {mode === "unshare" && (
        <ConfirmRow
          question={t("Der Kunde sieht es dann nicht mehr.")}
          yes={t("Ja, zurücknehmen")}
          isBusy={changing.isLoading}
          onNo={() => setMode(null)}
          onYes={() => save({ action: "unshare" })}
        />
      )}
      {mode === "delete" && (
        <ConfirmRow
          question={t("Diese Zusatzleistung löschen?")}
          yes={t("Ja, löschen")}
          isDanger
          isBusy={removing.isLoading}
          onNo={() => setMode(null)}
          onYes={async () => {
            setProblem(null);
            const result = await remove({ submitId, serviceId: row._id });
            if ("error" in result) setProblem(answerText(result.error));
            setMode(null);
          }}
        />
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(problem)}
        </p>
      )}

      {mode === null && maySign && signs && row.sharedAt && !row.confirmed && (
        <button
          type="button"
          onClick={() => setMode("sign")}
          className={buttonClasses("primary")}
        >
          <PenLine className="h-4 w-4" aria-hidden="true" />
          {t("Kunde unterschreibt hier")}
        </button>
      )}
      {mode === null && (mayManage || row.mayEdit) && !row.confirmed && (
        <div className="flex flex-wrap gap-2">
          {mayManage && canStillChange && !isChecked && (
            <button
              type="button"
              onClick={() => setMode("check")}
              className={buttonClasses("secondary")}
            >
              {t("Prüfen")}
            </button>
          )}
          {mayManage && canStillChange && isChecked && (
            <button
              type="button"
              onClick={() => setMode("share")}
              className={buttonClasses("secondary")}
            >
              {t("Dem Kunden zeigen")}
            </button>
          )}
          {mayPrice && canStillChange && isChecked && (
            <button
              type="button"
              onClick={() => setMode("check")}
              className={buttonClasses("quiet")}
            >
              {t("Preis ändern")}
            </button>
          )}
          {mayManage && canStillChange && row.state !== "returned" && (
            <button
              type="button"
              onClick={() => setMode("return")}
              className={buttonClasses("quiet")}
            >
              {t("Zurückgeben")}
            </button>
          )}
          {mayManage && !canStillChange && (
            <button
              type="button"
              onClick={() => setMode("unshare")}
              className={buttonClasses("quiet")}
            >
              {t("Freigabe zurücknehmen")}
            </button>
          )}
          {row.mayEdit && (
            <>
              <button
                type="button"
                onClick={() => setMode("edit")}
                className={buttonClasses("quiet")}
              >
                {t("Ändern")}
              </button>
              <button
                type="button"
                onClick={() => setMode("delete")}
                className={buttonClasses("quiet", "text-red-700")}
              >
                {t("Löschen")}
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
};

export default ExtraServiceCard;
