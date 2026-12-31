"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { usePublishLegalTextMutation } from "@com.synergy/frontend-backend-dashboard/api/legal";
import {
  LEGAL_KINDS,
  LEGAL_LIMITS,
  type LegalInput,
  type LegalKind,
  type LegalText,
  parseLegalText,
  type UsedService,
} from "@com.synergy/frontend-backend-dashboard/companies/legal";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  ActionButton,
  ProblemText,
  Question,
  TextField,
} from "../../offers/fields";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { useT } from "../../shared/language/useT";

const EMPTY_SERVICE: UsedService = { name: "", purpose: "", place: "" };

/** Without the start that says which kind of file it is. */
const asBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** A new version, starting with the text of the one that counts now. */
export const LegalTextForm = ({
  kind,
  current,
  onClose,
}: {
  kind: LegalKind;
  current?: LegalText;
  onClose: () => void;
}) => {
  const t = useT();
  const [publish, { isLoading }] = usePublishLegalTextMutation();
  const fileId = useId();
  const [draft, setDraft] = useState<LegalInput>({
    kind,
    label: "",
    validFrom: todayInVienna(),
    changes: "",
    text: current?.text ?? "",
    services: current?.services.length ? current.services : [EMPTY_SERVICE],
    pdf: null,
  });
  const [checked, setChecked] = useState<LegalInput | null>(null);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const errors = problem?.fields ?? {};
  const change = (part: Partial<LegalInput>) => {
    setDraft((before) => ({ ...before, ...part }));
    setChecked(null);
  };
  const changeService = (index: number, part: Partial<UsedService>) =>
    change({
      services: draft.services.map((entry, at) =>
        at === index ? { ...entry, ...part } : entry
      ),
    });

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > LEGAL_LIMITS.pdfBytes) {
      setProblem({
        message: "",
        fields: {
          pdf: t(
            `Das PDF ist zu groß. Bitte höchstens ${LEGAL_LIMITS.pdfBytes / 1_000_000} MB.`
          ),
        },
      });
      return;
    }
    setProblem(null);
    try {
      change({ pdf: { name: file.name, base64: await asBase64(file) } });
    } catch {
      setProblem({
        message: "",
        fields: { pdf: t("Die Datei konnte nicht gelesen werden.") },
      });
    }
  };

  const check = () => {
    const parsed = parseLegalText(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    setChecked(parsed.value);
  };

  const submit = async () => {
    if (!checked) return;
    const result = await publish(checked);
    if ("error" in result) {
      setProblem(settingsProblem(result.error));
      setChecked(null);
    } else onClose();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("Name der Fassung")}
          placeholder={t("z. B. Jänner 2027")}
          autoFocus
          maxLength={LEGAL_LIMITS.label}
          value={draft.label}
          error={t(errors.label)}
          onChange={(label) => change({ label })}
        />
        <TextField
          label={t("Gilt ab")}
          type="date"
          value={draft.validFrom}
          error={t(errors.validFrom)}
          onChange={(validFrom) => change({ validFrom })}
        />
      </div>
      <TextField
        label={t("Was ist neu? (freiwillig)")}
        help={t("Steht in der E-Mail an die Firmen und bei der Zustimmung.")}
        rows={2}
        maxLength={LEGAL_LIMITS.changes}
        value={draft.changes}
        error={t(errors.changes)}
        onChange={(changes) => change({ changes })}
      />
      {kind === "services" ? (
        <div className="flex flex-col gap-4">
          {draft.services.map((service, index) => (
            <fieldset
              key={index}
              className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-3"
            >
              <legend className="px-1 text-sm font-medium text-gray-700">
                {t(`Dienst ${index + 1}`)}
              </legend>
              <TextField
                label={t("Name")}
                maxLength={LEGAL_LIMITS.serviceText}
                value={service.name}
                onChange={(name) => changeService(index, { name })}
              />
              <TextField
                label={t("Wofür")}
                maxLength={LEGAL_LIMITS.serviceText}
                value={service.purpose}
                onChange={(purpose) => changeService(index, { purpose })}
              />
              <TextField
                label={t("Wo die Daten liegen")}
                maxLength={LEGAL_LIMITS.serviceText}
                value={service.place}
                onChange={(place) => changeService(index, { place })}
              />
              {draft.services.length > 1 && (
                <ActionButton
                  variant="quiet"
                  icon={Trash2}
                  className="justify-self-start"
                  onClick={() =>
                    change({
                      services: draft.services.filter((_, at) => at !== index),
                    })
                  }
                >
                  {t("Entfernen")}
                </ActionButton>
              )}
            </fieldset>
          ))}
          <ProblemText>{t(errors.services)}</ProblemText>
          <div>
            <ActionButton
              icon={Plus}
              onClick={() =>
                change({ services: [...draft.services, EMPTY_SERVICE] })
              }
            >
              {t("Weiterer Dienst")}
            </ActionButton>
          </div>
        </div>
      ) : (
        <>
          <TextField
            label={t("Text")}
            help={t(
              "„# “ am Anfang einer Zeile macht eine Überschrift, „- “ eine Liste. Eine leere Zeile beginnt einen neuen Absatz."
            )}
            rows={14}
            value={draft.text}
            error={t(errors.text)}
            onChange={(text) => change({ text })}
          />
          <div className="text-sm text-gray-900">
            <label htmlFor={fileId} className="mb-1 block">
              {t("Oder als PDF, auch zusätzlich zum Text")}
            </label>
            <input
              id={fileId}
              type="file"
              accept="application/pdf"
              aria-invalid={!!errors.pdf}
              onChange={(event) => pick(event.target.files?.[0])}
              className="block w-full text-sm file:mr-3 file:min-h-[44px] file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-gray-300 file:bg-white file:px-4 file:font-semibold file:text-gray-800"
            />
            {draft.pdf && (
              <p className="mt-1 break-words text-gray-600">
                {t(`Gewählt: ${draft.pdf.name}`)}{" "}
              </p>
            )}
            <ProblemText className="mt-1">{t(errors.pdf)}</ProblemText>
          </div>
        </>
      )}
      <ProblemText>{t(problem?.message)}</ProblemText>
      {checked ? (
        <Question
          confirm={t("Veröffentlichen")}
          isBusy={isLoading}
          onConfirm={submit}
          onCancel={() => setChecked(null)}
        >
          {t(
            `„${checked.label}“ gilt dann für alle Firmen${LEGAL_KINDS[kind].mustAccept ? " und muss von jeder bestätigt werden." : "."} Danach lässt sich der Text nicht mehr ändern.`
          )}
        </Question>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton variant="primary" onClick={check}>
            {t("Veröffentlichen")}
          </ActionButton>
          <ActionButton onClick={onClose}>{t("Abbrechen")}</ActionButton>
        </div>
      )}
    </div>
  );
};

export default LegalTextForm;
