"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { History } from "lucide-react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { companyHeaders } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { usePageTitle } from "../shared/page/usePageTitle";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import {
  auditEntryHref,
  AuditEntryView,
  AuditRefs,
  describeChange,
  describeEntry,
  entityChoices,
  FIELD_LABELS,
  formatAuditDate,
  personName,
} from "./auditDisplay";
import { useT } from "../shared/language/useT";
import { apiPath } from "@com.synergy/frontend-backend-dashboard/language/languages";

interface AuditPage {
  success: boolean;
  data?: AuditEntryView[];
  hasMore?: boolean;
  nextCursor?: string | null;
  users?: AuditRefs["users"];
  teams?: AuditRefs["teams"];
  steps?: AuditRefs["steps"];
  error?: string;
}

/**
 * /dashboard/protokoll — Änderungsprotokoll for full admins: who changed
 * status, rights, teams and shares, when, with the value before and after.
 * Read-only. `?submitId=<id>` opens it filtered to one Anfrage.
 */
export const AuditLogList = () => {
  const t = useT();
  usePageTitle(t("Änderungsprotokoll"));
  const { isAdmin, isLoading: accessLoading } = useAccess();
  const { isOn } = useFeatures();
  const [entityType, setEntityType] = useState("");
  const [field, setField] = useState("");
  const [submitId, setSubmitId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState<AuditEntryView[]>([]);
  const [refs, setRefs] = useState<AuditRefs>({
    users: {},
    teams: {},
    steps: {},
  });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Answers to an older filter must not overwrite the current list.
  const latestRequest = useRef(0);

  useEffect(() => {
    setSubmitId(new URLSearchParams(window.location.search).get("submitId"));
    setReady(true);
  }, []);

  const load = useCallback(
    async (cursor: string | null) => {
      const request = ++latestRequest.current;
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (entityType) params.set("entityType", entityType);
      if (field) params.set("field", field);
      if (submitId) params.set("submitId", submitId);
      if (cursor) params.set("cursor", cursor);
      try {
        const res = await fetch(
          apiPath(`/api/dashboard/admin/auditLog?${params}`),
          {
            headers: companyHeaders(),
          }
        );
        const body: AuditPage = await res.json();
        if (request !== latestRequest.current) return;
        if (!res.ok || !body.success) throw new Error(body.error);
        const page = body.data ?? [];
        setEntries((previous) => (cursor ? [...previous, ...page] : page));
        setRefs((previous) => ({
          users: { ...(cursor ? previous.users : {}), ...body.users },
          teams: { ...(cursor ? previous.teams : {}), ...body.teams },
          steps: { ...(cursor ? previous.steps : {}), ...body.steps },
        }));
        setNextCursor(body.hasMore ? (body.nextCursor ?? null) : null);
      } catch {
        if (request !== latestRequest.current) return;
        setError("Das Protokoll konnte nicht geladen werden.");
      } finally {
        if (request === latestRequest.current) setLoading(false);
      }
    },
    [entityType, field, submitId]
  );

  useEffect(() => {
    if (ready && isAdmin) load(null);
  }, [ready, isAdmin, load]);

  if (accessLoading) {
    return (
      <Page>
        <p className="text-sm text-gray-600">{t("Wird geladen…")}</p>
      </Page>
    );
  }
  if (!isAdmin) {
    return (
      <Page>
        <p className="text-sm text-gray-600">{t("Nur für Administratoren.")}</p>
      </Page>
    );
  }

  return (
    <Page>
      <p className="text-sm text-gray-500">
        {t(
          "Wer hat wann Status, Rechte, Teams und Freigaben geändert – mit Wert vorher und nachher. Einträge können nicht geändert oder gelöscht werden."
        )}
      </p>
      {isOn("fileLog") && (
        <Link
          href={`/dashboard/protokoll/dateien${submitId ? `?projekt=${submitId}` : ""}`}
          className={`self-start text-sm ${linkClasses}`}
        >
          {t("Wer hat welche Datei geöffnet?")}
        </Link>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm text-gray-700">
          {t("Bereich")}
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="mt-1 rounded-lg border border-gray-300 p-2 text-sm"
          >
            <option value="">{t("Alle")}</option>
            {entityChoices(isOn).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-sm text-gray-700">
          {t("Was")}
          <select
            value={field}
            onChange={(e) => setField(e.target.value)}
            className="mt-1 rounded-lg border border-gray-300 p-2 text-sm"
          >
            <option value="">{t("Alles")}</option>
            {Object.entries(FIELD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        {submitId && (
          <span className="flex items-center rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">
            {t(`Nur Anfrage …${submitId.slice(-6)}`)}
            <button
              type="button"
              onClick={() => setSubmitId(null)}
              className="ms-2 text-gray-500 hover:text-gray-900"
              aria-label={t("Filter auf diese Anfrage entfernen")}
            >
              ×
            </button>
          </span>
        )}
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {t(error)}
        </p>
      )}
      {!loading && !error && entries.length === 0 && (
        <p className="text-sm text-gray-500">{t("Keine Einträge.")}</p>
      )}

      <ul className="flex flex-col gap-3">
        {entries.map((entry) => {
          const href = auditEntryHref(entry);
          return (
            <li
              key={entry._id}
              className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-gray-900">
                  {describeEntry(entry, refs, t)}
                  {href && (
                    <>
                      {" · "}
                      <Link href={href} className={linkClasses}>
                        {t("Anfrage öffnen")}
                      </Link>
                    </>
                  )}
                </p>
                <p className="text-xs text-gray-500">
                  {formatAuditDate(entry.createdAt)} ·{" "}
                  {personName(entry.actor?.dbUserId, refs, t)}
                </p>
              </div>
              <table className="mt-2 w-full text-left text-sm [&_td]:[overflow-wrap:anywhere]">
                <thead className="text-xs text-gray-500">
                  <tr>
                    <th className="py-1 pe-3 font-normal">{t("Was")}</th>
                    <th className="py-1 pe-3 font-normal">{t("Vorher")}</th>
                    <th className="py-1 font-normal">{t("Nachher")}</th>
                  </tr>
                </thead>
                <tbody>
                  {entry.changes.map((change, index) => {
                    const row = describeChange(
                      change,
                      refs,
                      entry.entityType,
                      t
                    );
                    return (
                      <tr
                        key={index}
                        className="border-t border-gray-100 align-top"
                      >
                        <td className="py-1 pe-3 text-gray-700">{row.label}</td>
                        <td className="py-1 pe-3 text-gray-500">
                          {row.before}
                        </td>
                        <td className="py-1 text-gray-900">{row.after}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </li>
          );
        })}
      </ul>

      {loading && <p className="text-sm text-gray-600">{t("Wird geladen…")}</p>}
      {!loading && nextCursor && (
        <button
          type="button"
          onClick={() => load(nextCursor)}
          className={buttonClasses("secondary", "self-center")}
        >
          {t("Ältere Einträge laden")}
        </button>
      )}
    </Page>
  );
};

function Page({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="mx-auto mt-16 flex max-w-5xl flex-col gap-4 p-4">
      <div className="flex items-center gap-2">
        <History className="h-6 w-6 text-gray-500" aria-hidden="true" />
        <h1 className="text-2xl font-bold">{t("Änderungsprotokoll")}</h1>
      </div>
      {children}
    </div>
  );
}
