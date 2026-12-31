"use client";

import { type ChangeEvent, useState } from "react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ExternalLink, Trash2, Upload } from "lucide-react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  useGetPvPriceListQuery,
  useRemovePvPriceListMutation,
  useUploadPvPriceListMutation,
} from "@com.synergy/frontend-backend-dashboard/pvPriceListApi";
import { usePageTitle } from "../shared/page/usePageTitle";

const FAILED = "Das hat nicht geklappt. Bitte noch einmal versuchen.";

const day = (date: string): string =>
  new Date(date).toLocaleDateString("de-AT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

const messageOf = (error: unknown): string => {
  const text = (error as { data?: { error?: unknown } })?.data?.error;
  return typeof text === "string" ? text : FAILED;
};

/**
 * /dashboard/pv-preise — admins upload the price list behind the guide prices
 * of the PV-Konfigurator. Prices are never shown here or on the website.
 */
export const PvPreise = () => {
  usePageTitle("Preise im PV-Konfigurator");
  const { isLoading, isAdmin } = useAccess();
  const {
    data,
    isLoading: listLoading,
    isError,
  } = useGetPvPriceListQuery(undefined, { skip: !isAdmin });
  const [upload, { isLoading: uploading }] = useUploadPvPriceListMutation();
  const [remove, { isLoading: removing }] = useRemovePvPriceListMutation();
  const [message, setMessage] = useState<{
    text: string;
    ok: boolean;
  } | null>(null);
  const busy = uploading || removing;
  const list = data?.data;

  if (isLoading) {
    return <p className="mt-16 p-4 text-sm text-gray-500">Wird geladen…</p>;
  }
  if (!isAdmin) {
    return (
      <p className="mt-16 p-4 text-sm text-gray-600">
        Dieser Bereich ist nur für Administratoren.
      </p>
    );
  }

  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setMessage(null);
    try {
      const content: unknown = JSON.parse(await file.text());
      await upload(content).unwrap();
      setMessage({ text: "Die neuen Preise sind gespeichert.", ok: true });
    } catch (error) {
      setMessage({
        text:
          error instanceof SyntaxError
            ? "Das ist keine Preisdatei. Bitte die Datei prices.json auswählen."
            : messageOf(error),
        ok: false,
      });
    } finally {
      // The same file can be picked again after it was corrected.
      input.value = "";
    }
  };

  const takeOffline = async () => {
    if (
      !window.confirm(
        "Preise löschen? Der PV-Konfigurator zeigt dann keinen Richtwert mehr, sondern verspricht ein persönliches Angebot."
      )
    ) {
      return;
    }
    setMessage(null);
    try {
      await remove().unwrap();
      setMessage({ text: "Die Preise sind gelöscht.", ok: true });
    } catch (error) {
      setMessage({ text: messageOf(error), ok: false });
    }
  };

  return (
    <div className="mx-auto mt-12 flex max-w-3xl flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Preise im PV-Konfigurator</h1>
        <Link
          href="/pv-konfigurator"
          target="_blank"
          className="inline-flex items-center gap-1 text-sm text-synergy-dark-grey underline decoration-synergy-light-blue decoration-2 underline-offset-4"
        >
          PV-Konfigurator ansehen
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <p className="text-sm text-gray-600">
        Aus dieser Preisliste berechnet die Website den Richtwert. Besucher
        sehen nur eine gerundete Spanne, nie die Liste selbst.
      </p>

      <div className="rounded-2xl border border-synergy-light-grey bg-white p-5 text-sm">
        {listLoading && <p className="text-gray-500">Wird geladen…</p>}
        {isError && <p className="text-red-700">{FAILED}</p>}
        {!listLoading && !isError && !list && (
          <p>
            Noch keine Preise hochgeladen. Der PV-Konfigurator verspricht
            deshalb ein persönliches Angebot statt eines Richtwerts.
          </p>
        )}
        {list && (
          <dl className="grid gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
            {[
              ["Preisstand", day(list.stand)],
              ["Hochgeladen am", day(list.uploadedAt)],
              ["Systeme", list.systems.join(", ")],
              [
                "Richtwert bis",
                `${list.maxKwp} kWp und ${list.maxStorageKwh} kWh Speicher`,
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-gray-600">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <label
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-synergy-light-blue px-4 py-2 text-sm font-bold text-white focus-within:ring-4 focus-within:ring-synergy-light-blue/40 ${busy ? "pointer-events-none opacity-60" : "hover:brightness-95"}`}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          {uploading ? "Wird hochgeladen…" : "Preisdatei hochladen"}
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            disabled={busy}
            onChange={pickFile}
          />
        </label>
        {list && (
          <button
            type="button"
            disabled={busy}
            onClick={takeOffline}
            className="inline-flex items-center gap-2 rounded-lg border border-synergy-light-grey px-4 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-60"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Preise löschen
          </button>
        )}
      </div>
      <p className="text-xs text-gray-600">
        Die Datei heißt prices.json. Eine neue Datei ersetzt die alte.
      </p>
      {message && (
        <p
          role="status"
          className={`rounded-lg px-4 py-3 text-sm ${message.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
};
