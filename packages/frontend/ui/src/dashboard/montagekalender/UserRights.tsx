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
import { useOwnRoles } from "../builder/useOwnRoles";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const RIGHT_ERRORS: Record<string, string> = {
  LAST_ADMIN:
    "Mindestens ein Administrator muss bleiben – zuerst jemand anderem Admin-Rechte geben.",
  UNKNOWN_RIGHT: "Dieses Recht ist unbekannt.",
  ROLE_NOT_FOUND: "Diese Rolle gibt es nicht mehr.",
  Forbidden: "Dafür fehlen Ihnen die Rechte.",
};

/** New rights by hand, or a role; its rights are only for the question. */
interface Change {
  rights?: readonly string[];
  roleId?: string | null;
}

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
  const t = useT();
  const [updateUser, { isLoading }] = useUpdateAdminUserMutation();
  const [error, setError] = useState<string | null>(null);
  const [template, setTemplate] = useState<RightsTemplateKey | "">("");
  // Rights to save once the user agrees to lose their own admin rights.
  const [leaving, setLeaving] = useState<Change | null>(null);
  const templateId = useId();
  const roleSelectId = useId();
  const roles = useOwnRoles();
  const role = roles.find(({ id }) => id === user.roleId);
  const legacyRights = user.accessRights.filter((r) => !KNOWN.includes(r));

  const saveChange = async (change: Change, agreed = false) => {
    setError(null);
    if (
      isSelf &&
      !agreed &&
      user.accessRights.includes("all:*") &&
      change.rights &&
      !change.rights.includes("all:*")
    ) {
      setLeaving(change);
      return;
    }
    setLeaving(null);
    const result = await updateUser({
      id: user._id,
      ...(change.roleId !== undefined
        ? { roleId: change.roleId }
        : { accessRights: [...(change.rights ?? [])] }),
    });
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

  const save = (rights: string[]) => saveChange({ rights });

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
      {(roles.length > 0 || role) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={roleSelectId} className="text-gray-600">
            {t("Rolle")}
          </label>
          <select
            id={roleSelectId}
            value={role?.id ?? ""}
            disabled={isLoading}
            onChange={(event) => {
              const next = roles.find(({ id }) => id === event.target.value);
              void saveChange({
                roleId: next?.id ?? null,
                rights: next?.rights,
              });
            }}
            className="rounded-lg border border-synergy-light-grey py-1.5 pl-3 pr-8 text-sm"
          >
            <option value="">{t("keine, Rechte einzeln")}</option>
            {roles.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          {role && (
            <span className="text-xs text-gray-600">
              {t("Ein Haken einzeln geändert löst die Person von der Rolle.")}
            </span>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {KNOWN_ACCESS_RIGHTS.map((right) => (
          <label key={right} className="flex items-center gap-1">
            <input
              type="checkbox"
              disabled={isLoading}
              checked={user.accessRights.includes(right)}
              onChange={(e) => toggle(right, e.target.checked)}
            />
            {t(ACCESS_RIGHT_LABELS[right])}
          </label>
        ))}
      </div>
      {legacyRights.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-gray-500">
          {t("Weitere Rechte:")}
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
                aria-label={t(`${r} entfernen`)}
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
          {t("Vorlage")}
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
          <option value="">{t("auswählen …")}</option>
          {(Object.keys(RIGHTS_TEMPLATES) as RightsTemplateKey[]).map((key) => (
            <option key={key} value={key}>
              {t(RIGHTS_TEMPLATES[key].name)}
            </option>
          ))}
        </select>
      </div>
      {preview && (
        <div role="status" className="mt-2 rounded-lg bg-gray-50 p-3">
          {changesNothing && <p>{t("Diese Haken sind schon so gesetzt.")}</p>}
          {preview.added.length > 0 && (
            <p>
              {t(
                `Kommt dazu: ${preview.added.map((right) => t(right)).join(", ")}`
              )}
            </p>
          )}
          {preview.removed.length > 0 && (
            <p>
              {t(
                `Fällt weg: ${preview.removed.map((right) => t(right)).join(", ")}`
              )}
            </p>
          )}
          {hint && <p className="mt-1 text-gray-600">{t(hint)}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {!changesNothing && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => save(preview.rights)}
                className={buttonClasses("primary")}
              >
                {t("Übernehmen")}
              </button>
            )}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => setTemplate("")}
              className={buttonClasses("quiet")}
            >
              {t(changesNothing ? "Schließen" : "Abbrechen")}
            </button>
          </div>
        </div>
      )}

      {leaving && (
        <div role="alert" className="mt-2 rounded-lg bg-amber-50 p-3">
          <p className="text-amber-900">
            {t(
              "Sie nehmen sich selbst die Admin-Rechte. Danach haben Sie auf diese Seite keinen Zugriff mehr."
            )}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => saveChange(leaving, true)}
              className={buttonClasses("danger")}
            >
              {t("Ja, Rechte abgeben")}
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => setLeaving(null)}
              className={buttonClasses("secondary")}
            >
              {t("Abbrechen")}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-red-600">
          {t(error)}
        </p>
      )}
    </>
  );
};

export default UserRights;
