"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import {
  ACCESS_RIGHT_LABELS,
  KNOWN_ACCESS_RIGHTS,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  AdminUser,
  useUpdateAdminUserMutation,
} from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import {
  applyRightsTemplate,
  RIGHTS_TEMPLATES,
  RightsTemplateKey,
} from "@com.synergy/frontend-backend-dashboard/rightsTemplates";
import { buttonClasses } from "../shared/page/classes";

const RIGHT_ERRORS: Record<string, string> = {
  LAST_ADMIN:
    "Mindestens ein Administrator muss bleiben – zuerst jemand anderem Admin-Rechte geben.",
  UNKNOWN_RIGHT: "Dieses Recht ist unbekannt.",
  Forbidden: "Dafür fehlen Ihnen die Rechte.",
};

const KNOWN: readonly string[] = KNOWN_ACCESS_RIGHTS;

/**
 * Rights of one user: a tick for each, saved at once, and templates that set
 * the usual ticks together after a look at what changes.
 */
export const UserRights = ({
  user,
  isSelf,
}: {
  user: AdminUser;
  isSelf: boolean;
}) => {
  const [updateUser, { isLoading }] = useUpdateAdminUserMutation();
  const [error, setError] = useState<string | null>(null);
  const [template, setTemplate] = useState<RightsTemplateKey | "">("");
  // Rights to save once the user agrees to lose their own admin rights.
  const [leaving, setLeaving] = useState<string[] | null>(null);
  const templateId = useId();
  const legacyRights = user.accessRights.filter((r) => !KNOWN.includes(r));

  const save = async (next: string[], agreed = false) => {
    setError(null);
    if (
      isSelf &&
      !agreed &&
      user.accessRights.includes("all:*") &&
      !next.includes("all:*")
    ) {
      setLeaving(next);
      return;
    }
    setLeaving(null);
    const result = await updateUser({ id: user._id, accessRights: next });
    if ("error" in result) {
      const { status, data } = (result.error ?? {}) as {
        status?: unknown;
        data?: { error?: string };
      };
      setError(
        RIGHT_ERRORS[data?.error ?? ""] ??
          `Speichern fehlgeschlagen (${status ?? "?"}).`
      );
      return;
    }
    setTemplate("");
  };

  const toggle = (right: string, on: boolean) =>
    save(
      on
        ? [...user.accessRights, right]
        : user.accessRights.filter((r) => r !== right)
    );

  const preview = template
    ? applyRightsTemplate(user.accessRights, template)
    : null;
  const changesNothing =
    !!preview && !preview.added.length && !preview.removed.length;
  const hint = template ? RIGHTS_TEMPLATES[template].hint : null;

  return (
    <>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {KNOWN_ACCESS_RIGHTS.map((right) => (
          <label key={right} className="flex items-center gap-1">
            <input
              type="checkbox"
              disabled={isLoading}
              checked={user.accessRights.includes(right)}
              onChange={(e) => toggle(right, e.target.checked)}
            />
            {ACCESS_RIGHT_LABELS[right]}
          </label>
        ))}
      </div>
      {legacyRights.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-gray-500">
          Weitere Rechte:
          {legacyRights.map((r) => (
            <span
              key={r}
              className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 font-mono"
            >
              {r}
              <button
                type="button"
                disabled={isLoading}
                onClick={() => toggle(r, false)}
                aria-label={`${r} entfernen`}
                className="text-gray-400 hover:text-red-600"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label htmlFor={templateId} className="text-gray-600">
          Vorlage
        </label>
        <select
          id={templateId}
          value={template}
          disabled={isLoading}
          onChange={(e) => {
            setTemplate(e.target.value as RightsTemplateKey | "");
            setError(null);
          }}
          className="rounded-lg border border-synergy-light-grey py-1.5 pl-3 pr-8 text-sm"
        >
          <option value="">auswählen …</option>
          {(Object.keys(RIGHTS_TEMPLATES) as RightsTemplateKey[]).map((key) => (
            <option key={key} value={key}>
              {RIGHTS_TEMPLATES[key].name}
            </option>
          ))}
        </select>
      </div>
      {preview && (
        <div role="status" className="mt-2 rounded-lg bg-gray-50 p-3">
          {changesNothing && <p>Diese Haken sind schon so gesetzt.</p>}
          {preview.added.length > 0 && (
            <p>Kommt dazu: {preview.added.join(", ")}</p>
          )}
          {preview.removed.length > 0 && (
            <p>Fällt weg: {preview.removed.join(", ")}</p>
          )}
          {hint && <p className="mt-1 text-gray-600">{hint}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {!changesNothing && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => save(preview.rights)}
                className={buttonClasses("primary")}
              >
                Übernehmen
              </button>
            )}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => setTemplate("")}
              className={buttonClasses("quiet")}
            >
              {changesNothing ? "Schließen" : "Abbrechen"}
            </button>
          </div>
        </div>
      )}

      {leaving && (
        <div role="alert" className="mt-2 rounded-lg bg-amber-50 p-3">
          <p className="text-amber-900">
            Sie nehmen sich selbst die Admin-Rechte. Danach haben Sie auf diese
            Seite keinen Zugriff mehr.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => save(leaving, true)}
              className={buttonClasses("danger")}
            >
              Ja, Rechte abgeben
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => setLeaving(null)}
              className={buttonClasses("secondary")}
            >
              Abbrechen
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-red-600">
          {error}
        </p>
      )}
    </>
  );
};

export default UserRights;
