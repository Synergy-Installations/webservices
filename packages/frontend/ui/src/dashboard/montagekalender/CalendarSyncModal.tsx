"use client";

import { useEffect, useState } from "react";
import { Copy, RefreshCw, X } from "lucide-react";
import {
  useCalendarSyncActionMutation,
  useGetCalendarSyncQuery,
  useUpdateCalendarSyncMutation,
} from "@com.synergy/frontend-backend-dashboard/montageAdminApi";

const ERROR_TEXT: Record<string, string> = {
  INVALID_URL: "Die Adresse ist ungültig.",
  HTTPS_ONLY: "Bitte eine https://- oder webcal://-Adresse verwenden.",
  HOST_NOT_ALLOWED: "Diese Adresse ist nicht erlaubt.",
  NOT_A_CALENDAR: "Unter der Adresse wurde kein Kalender (iCal) gefunden.",
  TOO_LARGE: "Der Kalender ist zu groß (max. 5 MB).",
  TIMEOUT: "Der Kalender hat nicht rechtzeitig geantwortet.",
  TOO_MANY_REDIRECTS: "Zu viele Weiterleitungen.",
  FETCH_FAILED: "Der Kalender konnte nicht geladen werden.",
};

const errorText = (code?: string | null) =>
  code
    ? (ERROR_TEXT[code] ??
      (code.startsWith("HTTP_")
        ? `Der Kalender-Server antwortete mit Fehler ${code.slice(5)}.`
        : "Unbekannter Fehler."))
    : null;

const formatKey = (key: string) => key.split("-").reverse().join(".");

/**
 * "Kalender verbinden": per team, (1) the secret ICS feed to subscribe to the
 * team's Montagetermine in Google / Apple / Outlook and (2) the team's own
 * calendar whose busy days are blocked automatically (synced every 15 min).
 */
export function CalendarSyncModal({
  teams,
  onClose,
}: {
  teams: any[];
  onClose: () => void;
}) {
  const [teamId, setTeamId] = useState(
    teams.length > 0 ? String(teams[0]._id) : ""
  );
  const { data, isFetching, isError } = useGetCalendarSyncQuery(teamId, {
    skip: !teamId,
  });
  const status = data?.data;
  const [update, { isLoading: saving }] = useUpdateCalendarSyncMutation();
  const [action, { isLoading: acting }] = useCalendarSyncActionMutation();

  const [importUrl, setImportUrl] = useState("");
  const [allDayOnly, setAllDayOnly] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setImportUrl(status?.externalCalendarUrl ?? "");
    setAllDayOnly(status?.externalAllDayOnly ?? true);
  }, [status?.teamId, status?.externalCalendarUrl, status?.externalAllDayOnly]);

  useEffect(() => setMessage(null), [teamId]);

  const feedUrl = status?.feedUrl ?? "";
  const webcalUrl = feedUrl.replace(/^https?:\/\//, "webcal://");

  const save = async () => {
    setMessage(null);
    const res: any = await update({
      teamId,
      externalCalendarUrl: importUrl,
      externalAllDayOnly: allDayOnly,
    });
    if (res?.error) {
      setMessage({
        ok: false,
        text: errorText(res.error?.data?.error) ?? "Speichern fehlgeschlagen.",
      });
    } else if (res?.data?.data?.syncError) {
      setMessage({
        ok: false,
        text: `Gespeichert, aber: ${errorText(res.data.data.syncError)}`,
      });
    } else {
      setMessage({
        ok: true,
        text: importUrl
          ? "Gespeichert und synchronisiert."
          : "Verbindung entfernt.",
      });
    }
  };

  const syncNow = async () => {
    setMessage(null);
    const res: any = await action({ teamId, action: "sync" });
    setMessage(
      res?.error
        ? { ok: false, text: errorText(res.error?.data?.error) ?? "Fehler." }
        : { ok: true, text: "Synchronisiert." }
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4">
      <div className="mt-16 w-full max-w-xl rounded-xl bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Kalender verbinden</h2>
          <button type="button" onClick={onClose} aria-label="Schließen">
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </div>

        {teams.length > 1 && (
          <select
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="mb-3 w-full rounded-lg border border-synergy-light-grey px-3 py-2 text-sm"
          >
            {teams.map((t: any) => (
              <option key={t._id} value={String(t._id)}>
                {t.name}
              </option>
            ))}
          </select>
        )}

        {isFetching && !status && (
          <p className="text-sm text-gray-400">Wird geladen…</p>
        )}
        {isError && (
          <p className="text-sm text-red-600">
            Einstellungen konnten nicht geladen werden.
          </p>
        )}

        {status && (
          <div className="flex flex-col gap-5 text-sm">
            {/* Export */}
            <section>
              <h3 className="font-semibold">
                1. Montagetermine im eigenen Kalender anzeigen
              </h3>
              <p className="mb-2 text-gray-600">
                Diese Adresse in Google Kalender („Andere Kalender → Per URL“),
                Apple Kalender („Ablage → Neues Kalenderabo“) oder Outlook
                („Kalender hinzufügen → Aus dem Internet“) eintragen. Neue
                Termine erscheinen automatisch.
              </p>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={feedUrl}
                  onFocus={(e) => e.target.select()}
                  className="w-full rounded-lg border border-synergy-light-grey bg-gray-50 px-3 py-2 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(feedUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-synergy-light-grey px-3 py-2 hover:bg-synergy-light-grey"
                >
                  <Copy className="h-4 w-4" /> {copied ? "Kopiert" : "Kopieren"}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs">
                <a
                  href={webcalUrl}
                  className="text-synergy-light-blue hover:underline"
                >
                  In Kalender-App öffnen
                </a>
                <button
                  type="button"
                  disabled={acting}
                  onClick={async () => {
                    if (
                      window.confirm(
                        "Neuen Link erzeugen? Der alte Link funktioniert danach nicht mehr und muss in allen Kalendern ersetzt werden."
                      )
                    )
                      await action({ teamId, action: "rotate" });
                  }}
                  className="text-gray-500 hover:underline"
                >
                  Neuen Link erzeugen
                </button>
              </div>
              <p className="mt-1 text-xs text-gray-400">
                Der Link ist geheim – er enthält Kundendaten. Nicht weitergeben.
              </p>
            </section>

            {/* Import */}
            <section>
              <h3 className="font-semibold">
                2. Abwesenheiten aus dem eigenen Kalender übernehmen
              </h3>
              <p className="mb-2 text-gray-600">
                Die geheime iCal-Adresse Ihres Kalenders eintragen (Google:
                Kalendereinstellungen → „Privatadresse im iCal-Format“; iCloud:
                Kalender teilen → „Öffentlicher Kalender“; Outlook: „Kalender
                veröffentlichen“ → ICS-Link). Belegte Tage werden alle 15
                Minuten automatisch blockiert.
              </p>
              <input
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
                className="w-full rounded-lg border border-synergy-light-grey px-3 py-2 font-mono text-xs"
              />
              <label className="mt-2 flex items-center gap-2 text-gray-600">
                <input
                  type="checkbox"
                  checked={allDayOnly}
                  onChange={(e) => setAllDayOnly(e.target.checked)}
                />
                Nur ganztägige Termine blockieren (z. B. Urlaub) – kurze Termine
                wie „Arzt 9:00“ blockieren keinen Montagetag
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={save}
                  className="rounded-lg bg-synergy-light-blue px-3 py-2 font-medium text-white disabled:opacity-50"
                >
                  {saving ? "Wird gespeichert…" : "Speichern"}
                </button>
                {status.externalCalendarUrl && (
                  <button
                    type="button"
                    disabled={acting}
                    onClick={syncNow}
                    className="inline-flex items-center gap-1 rounded-lg border border-synergy-light-grey px-3 py-2 hover:bg-synergy-light-grey disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${acting ? "animate-spin" : ""}`}
                    />
                    Jetzt synchronisieren
                  </button>
                )}
              </div>

              {message && (
                <p
                  className={`mt-2 ${message.ok ? "text-green-700" : "text-red-600"}`}
                >
                  {message.text}
                </p>
              )}
              {status.externalCalendarUrl && (
                <div className="mt-2 text-xs text-gray-500">
                  {status.externalSyncedAt
                    ? `Zuletzt synchronisiert: ${new Date(
                        status.externalSyncedAt
                      ).toLocaleString("de-AT")}`
                    : "Noch nicht synchronisiert."}
                  {status.externalSyncError && !message && (
                    <span className="block text-red-600">
                      Letzter Fehler: {errorText(status.externalSyncError)}
                    </span>
                  )}
                </div>
              )}
              {status.externalSyncConflicts.length > 0 && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                  Achtung: An diesen Tagen ist laut Kalender niemand verfügbar,
                  es ist aber schon eine Montage eingeplant:{" "}
                  {status.externalSyncConflicts.map(formatKey).join(", ")}.
                  Bitte mit dem Büro abstimmen.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export default CalendarSyncModal;
