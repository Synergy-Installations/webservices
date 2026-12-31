"use client";

import {
  ACCESS_RIGHT_LABELS,
  KNOWN_ACCESS_RIGHTS,
  type KnownAccessRight,
} from "@com.synergy/frontend-backend-dashboard/access";
import { useGetSetupQuery } from "@com.synergy/frontend-backend-dashboard/api/builder";
import { ownRoleKey } from "@com.synergy/frontend-backend-dashboard/builder/audiences";
import {
  listFor,
  type MenuSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import {
  type OwnRole,
  ROLE_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/builder/roles";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  type AdminUser,
  useGetAdminUsersQuery,
} from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  RIGHTS_TEMPLATES,
  type RightsTemplateKey,
} from "@com.synergy/frontend-backend-dashboard/rightsTemplates";
import { Plus } from "lucide-react";
import { useState } from "react";
import { AskFirst } from "../calendar/AskFirst";
import { Field, TextField } from "../orders/Field";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { dashboardMenu } from "../shared/layout/menu";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { ChoiceBar } from "./ChoiceBar";
import { checkClasses } from "./formClasses";
import { MenuPreview } from "./MenuPreview";
import { sampleViewer } from "./sampleViewers";
import { useSetupDraft } from "./useSetupDraft";
import { WithPreview } from "./WithPreview";
import { useT } from "../shared/language/useT";

const TEMPLATES = Object.keys(RIGHTS_TEMPLATES) as RightsTemplateKey[];
const nameOf = ({ firstName, lastName, emailAddress }: AdminUser) =>
  [firstName, lastName].filter(Boolean).join(" ") || emailAddress;

/** „Rollen“: names for rights that belong together. */
export const RolesEditor = () => {
  const t = useT();
  const draft = useSetupDraft("roles");
  const { me } = useAccess();
  const { isOn } = useFeatures();
  const { data: menuData } = useGetSetupQuery("menu", {
    skip: !isOn("menuEditor"),
  });
  const menu = (menuData?.data.value as MenuSetup | undefined) ?? null;
  const people = useGetAdminUsersQuery({ scope: "privileged", limit: 500 });
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [template, setTemplate] = useState<RightsTemplateKey>("office");
  const { value } = draft;
  if (!value || !me) return <SettingsLoading query={draft.query} />;

  const { roles } = value;
  const role = roles.find(({ id }) => id === chosenId) ?? roles[0];
  const change = (part: Partial<OwnRole>) =>
    draft.change({
      roles: roles.map((other) =>
        other.id === role?.id ? { ...other, ...part } : other
      ),
    });
  const add = () => {
    const { name, rights } = RIGHTS_TEMPLATES[template];
    const id = `rolle-${Math.random().toString(36).slice(2, 12)}`;
    const isTaken = roles.some((other) => other.name === name);
    draft.change({
      roles: [
        ...roles,
        {
          id,
          name: isTaken ? "" : name,
          description: "",
          rights: [...rights],
        },
      ],
    });
    setChosenId(id);
  };
  const holders = (people.data?.data ?? []).filter(
    (person) => !!role && person.roleId === role.id
  );
  const stored = draft.stored?.roles.find(({ id }) => id === role?.id);
  const hasNewRights =
    !!role && !!stored && stored.rights.join() !== role.rights.join();
  const errorOf = (field: string) =>
    role && draft.errors[`${role.id}.${field}`];

  return (
    <>
      {roles.length > 0 && role && (
        <ChoiceBar
          label={t("Rolle")}
          choices={roles.map(({ id, name }) => ({
            key: id,
            name: name || t("Ohne Namen"),
          }))}
          value={role.id}
          onChange={setChosenId}
        />
      )}
      {draft.errors.roles && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {t(draft.errors.roles)}
        </p>
      )}
      {role && (
        <WithPreview
          previewTitle={t(`Menü für „${role.name || t("Ohne Namen")}“`)}
          preview={
            <MenuPreview
              menu={dashboardMenu(
                sampleViewer(ownRoleKey(role.id), me.company, roles).viewer,
                isOn,
                menu &&
                  listFor(menu, "menu", {
                    base: "office",
                    own: ownRoleKey(role.id),
                  })
              )}
            />
          }
        >
          <div className="space-y-4">
            <TextField
              label={t("Name")}
              value={role.name}
              maxLength={ROLE_LIMITS.name}
              hint={t(errorOf("name"))}
              onChange={(name) => change({ name })}
            />
            <TextField
              label={t("Wofür")}
              hint={t(
                errorOf("description") ?? "Ein kurzer Satz (freiwillig)."
              )}
              value={role.description}
              maxLength={ROLE_LIMITS.description}
              onChange={(description) => change({ description })}
            />
            <fieldset>
              <legend className="text-sm font-medium text-gray-900">
                {t("Darf")}
              </legend>
              {KNOWN_ACCESS_RIGHTS.map((right: KnownAccessRight) => (
                <label
                  key={right}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
                >
                  <input
                    type="checkbox"
                    checked={role.rights.includes(right)}
                    onChange={(event) =>
                      change({
                        rights: KNOWN_ACCESS_RIGHTS.filter((other) =>
                          other === right
                            ? event.target.checked
                            : role.rights.includes(other)
                        ),
                      })
                    }
                    className={checkClasses}
                  />
                  {t(ACCESS_RIGHT_LABELS[right])}
                </label>
              ))}
              {!role.rights.length && (
                <p className="text-sm text-gray-600">
                  {t(
                    "Ohne Haken sieht die Person nur, wozu sie eingeladen ist, und die Termine des eigenen Teams."
                  )}
                </p>
              )}
              {errorOf("rights") && (
                <p role="alert" className="text-sm text-red-700">
                  {t(errorOf("rights"))}
                </p>
              )}
            </fieldset>
            <div className="text-sm">
              <p className="font-medium text-gray-900">
                {t("Diese Rolle haben")}
              </p>
              <p className="text-gray-700">
                {people.isError
                  ? t("Die Personen konnten nicht geladen werden.")
                  : holders.map(nameOf).join(", ") ||
                    t(
                      "Noch niemand. Sie teilen sie im Montagekalender unter „Verwaltung“ bei den Personen zu."
                    )}
              </p>
              {hasNewRights && holders.length > 0 && (
                <p
                  role="status"
                  className="mt-2 rounded-lg bg-amber-50 p-3 text-amber-900"
                >
                  {t(
                    `Nach dem Speichern gelten die neuen Rechte sofort für ${holders.length === 1 ? "diese Person" : `diese ${holders.length} Personen`}.`
                  )}
                </p>
              )}
            </div>
            <AskFirst
              className={buttonClasses("flush", "!text-red-700")}
              question={t(
                holders.length
                  ? "Rolle löschen? Wer sie hat, behält die Rechte."
                  : "Rolle löschen?"
              )}
              yes={t("Ja, löschen")}
              onYes={() =>
                draft.change({
                  roles: roles.filter(({ id }) => id !== role.id),
                })
              }
            >
              {t("Rolle löschen")}
            </AskFirst>
          </div>
        </WithPreview>
      )}
      {!role && (
        <p className="text-sm text-gray-700">
          {t(
            "Noch keine eigenen Rollen. Fangen Sie mit einer Vorlage an und ändern Sie dann die Haken."
          )}
        </p>
      )}
      {roles.length < ROLE_LIMITS.roles && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <Field label={t("Neue Rolle, wie")} className="min-w-[11rem]">
            <select
              value={template}
              onChange={(event) =>
                setTemplate(event.target.value as RightsTemplateKey)
              }
              className={`font-normal ${inputClasses}`}
            >
              {TEMPLATES.map((key) => (
                <option key={key} value={key}>
                  {t(RIGHTS_TEMPLATES[key].name)}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            onClick={add}
            className={buttonClasses("secondary")}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("Hinzufügen")}
          </button>
        </div>
      )}
      <SaveRow {...draft.row} />
    </>
  );
};

export default RolesEditor;
