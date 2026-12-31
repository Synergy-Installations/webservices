"use client";

import { useEffect, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import {
  useCalendarSyncActionMutation,
  useGetCalendarSyncQuery,
  useUpdateCalendarSyncMutation,
} from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { AskFirst } from "../calendar/AskFirst";
import {
  buttonClasses,
  inputClasses,
  linkClasses,
} from "../shared/page/classes";
import { ModalWindow } from "../shared/page/ModalDialog";
import { useT } from "../shared/language/useT";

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
  const t = useT();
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
        text:
          errorText(res.error?.data?.error) ?? t("Speichern fehlgeschlagen."),
      });
    } else if (res?.data?.data?.syncError) {
      setMessage({
        ok: false,
        text: `Gespeichert, aber: ${errorText(res.data.data.syncError)}`,
      });
    } else {
      setMessage({
        ok: true,
        text: t(
          importUrl ? "Gespeichert und synchronisiert." : "Verbindung entfernt."
        ),
      });
    }
  };

  const syncNow = async () => {
    setMessage(null);
    const res: any = await action({ teamId, action: "sync" });
    setMessage(
      res?.error
        ? { ok: false, text: errorText(res.error?.data?.error) ?? t("Fehler.") }
        : { ok: true, text: t("Synchronisiert.") }
    );
  };

  return (
    <ModalWindow title={t("Kalender verbinden")} onClose={onClose}>
      {teams.length > 1 && (
        <select
          aria-label={t("Team")}
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          className={`mb-3 ${inputClasses}`}
        >
          {teams.map((t: any) => (
            <option key={t._id} value={String(t._id)}>
              {t.name}
            </option>
          ))}
        </select>
      )}

      {isFetching && !status && (
        <p role="status" className="text-sm text-gray-600">
          {t("Wird geladen…")}
        </p>
      )}
      {isError && (
        <p role="alert" className="text-sm text-red-700">
          {t("Einstellungen konnten nicht geladen werden.")}
        </p>
      )}

      {status && (
        <div className="flex flex-col gap-5 text-sm">
          {/* Export */}
          <section>
            <h3 className="font-semibold">
              {t("1. Montagetermine im eigenen Kalender anzeigen")}
            </h3>
            <p className="mb-2 text-gray-600">
              {t(
                "Diese Adresse in Google Kalender („Andere Kalender → Per URL“), Apple Kalender („Ablage → Neues Kalenderabo“) oder Outlook („Kalender hinzufügen → Aus dem Internet“) eintragen. Neue Termine erscheinen automatisch."
              )}
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                aria-label={t("Adresse für den eigenen Kalender")}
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
                className={buttonClasses("secondary", "shrink-0")}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span role="status">{t(copied ? "Kopiert" : "Kopieren")}</span>
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <a href={webcalUrl} className={linkClasses}>
                {t("In Kalender-App öffnen")}
              </a>
              <AskFirst
                disabled={acting}
                question={t(
                  "Der alte Link funktioniert danach nicht mehr und muss in allen Kalendern ersetzt werden."
                )}
                yes={t("Neuen Link erzeugen")}
                onYes={() => action({ teamId, action: "rotate" })}
                className={buttonClasses("quiet")}
              >
                {t("Neuen Link erzeugen")}
              </AskFirst>
            </div>
            <p className="mt-1 text-xs text-gray-600">
              {t(
                "Der Link ist geheim – er enthält Kundendaten. Nicht weitergeben."
              )}
            </p>
          </section>

          {/* Import */}
          <section>
            <h3 className="font-semibold">
              {t("2. Abwesenheiten aus dem eigenen Kalender übernehmen")}
            </h3>
            <p className="mb-2 text-gray-600">
              {t(
                "Die geheime iCal-Adresse Ihres Kalenders eintragen (Google: Kalendereinstellungen → „Privatadresse im iCal-Format“; iCloud: Kalender teilen → „Öffentlicher Kalender“; Outlook: „Kalender veröffentlichen“ → ICS-Link). Belegte Tage werden alle 15 Minuten automatisch blockiert."
              )}
            </p>
            <input
              aria-label={t("iCal-Adresse Ihres Kalenders")}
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
              {t(
                "Nur ganztägige Termine blockieren (z. B. Urlaub) – kurze Termine wie „Arzt 9:00“ blockieren keinen Montagetag"
              )}
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={save}
                className={buttonClasses("primary")}
              >
                {t(saving ? "Wird gespeichert…" : "Speichern")}
              </button>
              {status.externalCalendarUrl && (
                <button
                  type="button"
                  disabled={acting}
                  onClick={syncNow}
                  className={buttonClasses("secondary")}
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={`h-4 w-4 ${acting ? "animate-spin" : ""}`}
                  />
                  {t("Jetzt synchronisieren")}
                </button>
              )}
            </div>

            {message && (
              <p
                role={message.ok ? "status" : "alert"}
                className={`mt-2 ${message.ok ? "text-green-700" : "text-red-700"}`}
              >
                {t(message.text)}
              </p>
            )}
            {status.externalCalendarUrl && (
              <div className="mt-2 text-xs text-gray-600">
                {t(
                  status.externalSyncedAt
                    ? `Zuletzt synchronisiert: ${new Date(
                        status.externalSyncedAt
                      ).toLocaleString("de-AT")}`
                    : "Noch nicht synchronisiert."
                )}
                {status.externalSyncError && !message && (
                  <span className="block text-red-600">
                    {t(
                      `Letzter Fehler: ${errorText(status.externalSyncError) ?? ""}`
                    )}
                  </span>
                )}
              </div>
            )}
            {status.externalSyncConflicts.length > 0 && (
              <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                {t(
                  `Achtung: An diesen Tagen ist laut Kalender niemand verfügbar, es ist aber schon eine Montage eingeplant: ${status.externalSyncConflicts.map(formatKey).join(", ")}. Bitte mit dem Büro abstimmen.`
                )}
              </p>
            )}
          </section>
        </div>
      )}
    </ModalWindow>
  );
}

export default CalendarSyncModal;
