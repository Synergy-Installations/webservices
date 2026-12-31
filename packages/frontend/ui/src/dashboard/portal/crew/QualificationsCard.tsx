"use client";

import { FileUp, Plus } from "lucide-react";
import { useRef, useState } from "react";
import {
  useGetQualificationsQuery,
  useRemoveQualificationMutation,
  useSaveQualificationMutation,
  useUploadProofMutation,
} from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  QUALIFICATION_KINDS,
  type QualificationKind,
} from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import {
  parseQualification,
  type QualificationView,
  untilText,
  VALIDITY,
  validityOf,
} from "@com.synergy/frontend-backend-dashboard/portal/qualifications";
import {
  ActionButton,
  Choice,
  MoreMenu,
  ProblemText,
  QueryState,
  Question,
  TextField,
} from "../../offers/fields";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { useDownload } from "../../shared/files/useDownload";
import { Card } from "../../shared/page/Card";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { useT } from "../../shared/language/useT";

const Form = ({
  entry,
  onDone,
}: {
  entry: QualificationView | null;
  onDone: () => void;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveQualificationMutation();
  const [kind, setKind] = useState<QualificationKind>(entry?.kind ?? "licence");
  const [name, setName] = useState(entry?.name ?? "");
  const [validUntil, setValidUntil] = useState(entry?.validUntil ?? "");
  const [problem, setProblem] = useState<SettingsProblem | null>(null);

  const submit = async () => {
    const parsed = parseQualification({ kind, name, validUntil });
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    const result = await save({ id: entry?.id ?? null, value: parsed.value });
    if ("error" in result) setProblem(settingsProblem(result.error));
    else onDone();
  };
  return (
    <div className="grid gap-4 rounded-lg bg-gray-50 p-3 sm:grid-cols-2 sm:p-4">
      <div className="sm:col-span-2">
        <Choice
          label={t("Was ist es?")}
          options={t.all(QUALIFICATION_KINDS)}
          value={kind}
          onChange={setKind}
        />
      </div>
      <TextField
        label={t("Name")}
        placeholder={t("Haftpflichtversicherung")}
        value={name}
        error={problem?.fields.name}
        onChange={setName}
      />
      <TextField
        label={t("Gültig bis")}
        type="date"
        help={t("Leer lassen, wenn es nicht abläuft.")}
        value={validUntil}
        error={problem?.fields.validUntil}
        onChange={setValidUntil}
      />
      <div className="sm:col-span-2">
        <ProblemText className="mb-3">{t(problem?.message)}</ProblemText>
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
            {t("Speichern")}
          </ActionButton>
          <ActionButton disabled={isLoading} onClick={onDone}>
            {t("Abbrechen")}
          </ActionButton>
        </div>
      </div>
    </div>
  );
};

const Row = ({
  entry,
  soonDays,
}: {
  entry: QualificationView;
  soonDays: number;
}) => {
  const t = useT();
  const [upload, uploading] = useUploadProofMutation();
  const [remove, removing] = useRemoveQualificationMutation();
  const file = useRef<HTMLInputElement>(null);
  const proof = useDownload("Der Nachweis konnte nicht geladen werden.");
  const [mode, setMode] = useState<"edit" | "remove" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { text, tone } = VALIDITY[validityOf(entry, todayInVienna(), soonDays)];

  const send = async (picked: File | undefined) => {
    if (!picked) return;
    setProblem(null);
    const result = await upload({ id: entry.id, file: picked });
    if (file.current) file.current.value = "";
    if ("error" in result) {
      const { fields, message } = settingsProblem(result.error);
      setProblem(fields.file ?? message);
    }
  };
  if (mode === "edit") {
    return (
      <li className="py-3">
        <Form entry={entry} onDone={() => setMode(null)} />
      </li>
    );
  }
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="break-words font-medium text-gray-900">{entry.name}</p>
          <p className="text-gray-600">
            {t(QUALIFICATION_KINDS[entry.kind])},{" "}
            {t(untilText(entry.validUntil))}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <StatusBadge tone={tone}>{t(text)}</StatusBadge>
          <MoreMenu
            about={entry.name}
            disabled={uploading.isLoading || proof.isBusy}
            actions={[
              { label: t("Ändern"), onClick: () => setMode("edit") },
              !!entry.fileName && {
                label: t("Nachweis herunterladen"),
                onClick: () =>
                  proof.open(
                    `/api/dashboard/crew/qualifications/${entry.id}`,
                    entry.fileName!
                  ),
              },
              {
                label: t(
                  entry.fileName
                    ? "Neuen Nachweis hochladen"
                    : "Nachweis hochladen"
                ),
                icon: FileUp,
                onClick: () => file.current?.click(),
              },
              {
                label: t("Löschen"),
                isDanger: true,
                onClick: () => setMode("remove"),
              },
            ]}
          />
        </div>
      </div>
      <input
        ref={file}
        type="file"
        accept="application/pdf,image/png,image/jpeg"
        aria-label={t(`Nachweis für ${entry.name}`)}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => send(event.target.files?.[0])}
      />
      <p role="status" className="text-sm text-gray-600">
        {uploading.isLoading && t("Wird hochgeladen…")}
      </p>
      <ProblemText className="mt-1">{t(problem ?? proof.problem)}</ProblemText>
      {mode === "remove" && (
        <div className="mt-2">
          <Question
            confirm={t("Löschen")}
            variant="danger"
            isBusy={removing.isLoading}
            onConfirm={async () => {
              const result = await remove(entry.id);
              if ("error" in result) {
                setProblem(settingsProblem(result.error).message);
              }
              setMode(null);
            }}
            onCancel={() => setMode(null)}
          >
            {t(`„${entry.name}“ mit dem Nachweis löschen?`)}
          </Question>
        </div>
      )}
    </li>
  );
};

/** Befugnis, Versicherung, Kurse: until when they count, with a proof. */
export const QualificationsCard = () => {
  const t = useT();
  const query = useGetQualificationsQuery();
  const [isAdding, setIsAdding] = useState(false);
  return (
    <Card title={t("Befugnis, Versicherung und Kurse")}>
      {!query.data ? (
        <QueryState
          query={query}
          failed={t("Die Nachweise konnten nicht geladen werden.")}
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-gray-600">
            {t(
              "Ihre Auftraggeber sehen, ob etwas gültig ist, aber nicht den Nachweis selbst. Bevor etwas abläuft, bekommen Sie eine E-Mail."
            )}
          </p>
          <ul className="divide-y divide-gray-200">
            {query.data.data.list.map((entry) => (
              <Row
                key={entry.id}
                entry={entry}
                soonDays={query.data!.data.soonDays}
              />
            ))}
          </ul>
          <div className="mt-3">
            {isAdding ? (
              <Form entry={null} onDone={() => setIsAdding(false)} />
            ) : (
              <ActionButton icon={Plus} onClick={() => setIsAdding(true)}>
                {t("Hinzufügen")}
              </ActionButton>
            )}
          </div>
        </>
      )}
    </Card>
  );
};
