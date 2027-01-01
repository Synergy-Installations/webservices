"use client";

import { Plus, Trash2 } from "lucide-react";
import { useGetSubmitMembersQuery } from "@com.synergy/frontend-backend-dashboard/membersApi";
import {
  REQUEST_KINDS,
  REQUEST_LIMITS,
  REQUEST_TO,
  type RequestKind,
  type RequestTo,
  takesFiles,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import { useGetVaultsQuery } from "@com.synergy/frontend-backend-dashboard/vaultApi";
import {
  ActionButton,
  CheckField,
  SelectField,
  TextField,
} from "../offers/fields";
import { useT } from "../shared/language/useT";
import type { OwnRequest } from "./askDraft";

const TITLES: Record<RequestKind, string> = {
  photo: "z. B. Foto vom Zählerkasten",
  document: "z. B. Letzte Stromrechnung",
  text: "z. B. Wo kann das Gerüst stehen?",
  number: "z. B. Jahresverbrauch",
  choice: "z. B. Welche Farbe soll es sein?",
  date: "z. B. Termin für die Besichtigung",
};

/** One thing that is asked for, put together by hand. */
export const OwnRequestFields = ({
  submitId,
  value,
  mayReserve,
  onChange,
  onRemove,
}: {
  submitId: string;
  value: OwnRequest;
  mayReserve: boolean;
  onChange: (value: OwnRequest) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  const set = (next: Partial<OwnRequest>) => onChange({ ...value, ...next });
  const people =
    useGetSubmitMembersQuery(submitId, { skip: value.to !== "person" }).data
      ?.data.users ?? [];
  const isFile = takesFiles(value.kind);
  const folders =
    useGetVaultsQuery({ submitId }, { skip: !isFile }).data?.data.vaults ?? [];
  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t("Was?")}
          options={t.all(REQUEST_KINDS)}
          value={value.kind}
          onChange={(kind) => set({ kind: kind as RequestKind })}
        />
        <SelectField
          label={t("Von wem?")}
          options={t.all(REQUEST_TO)}
          value={value.to}
          onChange={(to) => set({ to: to as RequestTo })}
        />
      </div>
      {value.to === "person" && (
        <SelectField
          label={t("Person")}
          empty={t("Bitte wählen")}
          options={Object.fromEntries(
            people
              .filter(({ isAssignedCompany }) => !isAssignedCompany)
              .map(({ _id, firstName, lastName, emailAddress }) => [
                _id,
                [firstName, lastName].filter(Boolean).join(" ") ||
                  emailAddress ||
                  "–",
              ])
          )}
          value={value.toUserId}
          onChange={(toUserId) => set({ toUserId })}
        />
      )}
      <TextField
        label={t("Was wird gebraucht?")}
        placeholder={t(TITLES[value.kind])}
        value={value.title}
        maxLength={REQUEST_LIMITS.title}
        onChange={(title) => set({ title })}
      />
      <TextField
        label={t("Hinweis (freiwillig)")}
        rows={2}
        value={value.hint}
        maxLength={REQUEST_LIMITS.hint}
        onChange={(hint) => set({ hint })}
      />
      {value.kind === "number" && (
        <TextField
          label={t("Einheit (freiwillig)")}
          placeholder="kWh"
          value={value.unit}
          maxLength={REQUEST_LIMITS.unit}
          onChange={(unit) => set({ unit })}
        />
      )}
      {value.kind === "choice" && (
        <TextField
          label={t("Antworten zur Auswahl, jede in einer Zeile")}
          rows={3}
          value={value.options}
          onChange={(options) => set({ options })}
        />
      )}
      {value.kind === "date" && (
        <div className="space-y-2">
          {value.days.map((day, index) => (
            <div key={index} className="flex items-end gap-2">
              <TextField
                label={t(`Vorschlag ${index + 1}`)}
                type="date"
                className="flex-1"
                value={day}
                onChange={(next) =>
                  set({
                    days: value.days.map((other, at) =>
                      at === index ? next : other
                    ),
                  })
                }
              />
              {value.days.length > 1 && (
                <ActionButton
                  variant="quiet"
                  icon={Trash2}
                  onClick={() =>
                    set({ days: value.days.filter((_, at) => at !== index) })
                  }
                >
                  <span className="sr-only">
                    {t(`Vorschlag ${index + 1} entfernen`)}
                  </span>
                </ActionButton>
              )}
            </div>
          ))}
          {value.days.length < REQUEST_LIMITS.days && (
            <ActionButton
              variant="flush"
              icon={Plus}
              onClick={() => set({ days: [...value.days, ""] })}
            >
              {t("Weiterer Tag")}
            </ActionButton>
          )}
          {mayReserve && value.to === "customer" && (
            <CheckField
              label={t("Den Tag gleich für die Montage reservieren")}
              checked={value.reserves}
              onChange={(reserves) => set({ reserves })}
            />
          )}
        </div>
      )}
      {isFile && folders.length > 0 && (
        <SelectField
          label={t("Ordner für die Dateien")}
          empty={t("Automatisch")}
          options={Object.fromEntries(
            folders.map(({ _id, title }: { _id?: unknown; title?: string }) => [
              String(_id),
              title || t("Ohne Namen"),
            ])
          )}
          value={value.vaultId}
          onChange={(vaultId) => set({ vaultId })}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CheckField
          label={t("Muss da sein")}
          checked={value.isRequired}
          onChange={(isRequired) => set({ isRequired })}
        />
        <ActionButton variant="quiet" icon={Trash2} onClick={onRemove}>
          {t("Entfernen")}
        </ActionButton>
      </div>
    </div>
  );
};

export default OwnRequestFields;
