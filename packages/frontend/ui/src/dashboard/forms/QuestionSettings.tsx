import { useState } from "react";
import {
  CORE_FIELDS,
  type CoreField,
  coreFieldsFor,
} from "@com.synergy/frontend-backend-dashboard/forms/coreFields";
import {
  FORM_LIMITS,
  type FormQuestion,
  type QuestionnaireDefinition,
  questionsBefore,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  assignCoreField,
  changeQuestion,
  moveQuestionTo,
} from "@com.synergy/frontend-backend-dashboard/forms/edit";
import {
  hasOptions,
  QUESTION_KINDS,
  type QuestionKind,
} from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import { pageName } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { CheckField, SelectField, TextField } from "../offers/fields";
import { focusRing, linkClasses } from "../shared/page/classes";
import { PV_CONFIGURATORS_HREF } from "./addresses";
import { ConditionEditor } from "./ConditionEditor";
import { NumberField } from "./NumberField";
import { OptionsEditor } from "./OptionsEditor";
import { useT } from "../shared/language/useT";

const CHOICE_KINDS: Record<string, string> = Object.fromEntries(
  (["choice", "multiple", "cards"] as const).map((kind) => [
    kind,
    QUESTION_KINDS[kind].label,
  ])
);

const TITLE_LABELS: Partial<Record<QuestionKind, string>> = {
  consent: "Text neben dem Häkchen",
  note: "Überschrift (freiwillig)",
  contact: "Überschrift",
};

/** What only this kind of question has. */
const KindFields = ({
  question,
  change,
  configurators,
}: {
  question: FormQuestion;
  change: (patch: Partial<FormQuestion>) => void;
  configurators: Record<string, string>;
}) => {
  const t = useT();
  switch (question.kind) {
    case "choice":
    case "multiple":
    case "cards":
      return (
        <>
          <SelectField
            label={t("Darstellung")}
            value={question.kind}
            options={t.all(CHOICE_KINDS)}
            onChange={(kind) =>
              change({
                kind: kind as QuestionKind,
                several:
                  kind === "multiple" || (kind === "cards" && question.several),
              })
            }
          />
          {question.kind === "cards" && (
            <CheckField
              label={t("Mehrere Antworten möglich")}
              checked={question.several}
              onChange={(several) => change({ several })}
            />
          )}
          <OptionsEditor
            question={question}
            onChange={(options) => change({ options })}
          />
        </>
      );
    case "text":
      return (
        <>
          <CheckField
            label={t("Großes Feld für längere Texte")}
            checked={question.isLong}
            onChange={(isLong) => change({ isLong })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("Beispiel im leeren Feld")}
              value={question.placeholder}
              maxLength={FORM_LIMITS.title}
              onChange={(placeholder) => change({ placeholder })}
            />
            <NumberField
              label={t("Höchstens so viele Zeichen")}
              value={question.maxLength}
              onChange={(limit) => change({ maxLength: limit ?? 2000 })}
            />
          </div>
        </>
      );
    case "number":
      return (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <TextField
              label={t("Einheit")}
              placeholder={t("z. B. kWp")}
              value={question.unit}
              maxLength={20}
              onChange={(unit) => change({ unit })}
            />
            <NumberField
              label={t("Mindestens")}
              value={question.min}
              onChange={(min) => change({ min })}
            />
            <NumberField
              label={t("Höchstens")}
              value={question.max}
              onChange={(max) => change({ max })}
            />
            <NumberField
              label={t("Schritt")}
              value={question.step}
              onChange={(step) => change({ step: step || 1 })}
            />
          </div>
          <CheckField
            label={t("Mit Schieber")}
            help={t("Braucht „Mindestens“ und „Höchstens“.")}
            checked={question.hasSlider}
            onChange={(hasSlider) => change({ hasSlider })}
          />
        </>
      );
    case "date":
      return (
        <CheckField
          label={t("Nur Tage ab heute")}
          checked={question.onlyFuture}
          onChange={(onlyFuture) => change({ onlyFuture })}
        />
      );
    case "contact":
      return (
        <SelectField
          label={t("Telefonnummer")}
          help={t("Name und E-Mail werden immer verlangt.")}
          value={question.phone}
          options={{
            optional: t("fragen, freiwillig"),
            required: t("fragen, Pflicht"),
            off: t("nicht fragen"),
          }}
          onChange={(phone) =>
            change({ phone: phone as FormQuestion["phone"] })
          }
        />
      );
    case "files":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label={t("Was hochgeladen werden darf")}
            value={question.fileKinds}
            options={{
              all: t("Fotos und Dokumente"),
              photos: t("Nur Fotos"),
              documents: t("Nur Dokumente"),
            }}
            onChange={(fileKinds) =>
              change({ fileKinds: fileKinds as FormQuestion["fileKinds"] })
            }
          />
          <NumberField
            label={t(`Höchstens so viele Dateien (bis ${FORM_LIMITS.files})`)}
            value={question.maxFiles}
            onChange={(maxFiles) => change({ maxFiles: maxFiles ?? 1 })}
          />
        </div>
      );
    case "consent":
      return (
        <CheckField
          label={t("Zustimmung zum Datenschutz")}
          help={t(
            "Mit Link zu Ihrer Datenschutzseite. Eine davon muss es geben, als Pflicht."
          )}
          checked={question.isPrivacy}
          onChange={(isPrivacy) => change({ isPrivacy })}
        />
      );
    case "montage":
      return (
        <p className="text-sm text-gray-600">
          {t(
            "Der Kunde sieht nur Tage, an denen ein Team frei ist. Ist keiner frei, kommt die Anfrage ohne Termin."
          )}
        </p>
      );
    case "pv":
      return (
        <div>
          <SelectField
            label={t("Welcher Konfigurator")}
            help={t(
              "Der Standard rechnet mit allgemeinen Werten. Eigene zeigen Ihre Module, Preise und Texte."
            )}
            value={question.configurator}
            empty={t("Standard")}
            options={configurators}
            onChange={(configurator) => change({ configurator })}
          />
          <Link
            href={PV_CONFIGURATORS_HREF}
            className={`${linkClasses} mt-1 inline-flex min-h-[44px] items-center text-sm`}
          >
            {t("Eigene PV-Konfiguratoren")}
          </Link>
        </div>
      );
    default:
      return null;
  }
};

/** Everything about one question. It opens below its row in the list. */
export const QuestionSettings = ({
  definition,
  page,
  question,
  configurators,
  onChange,
}: {
  definition: QuestionnaireDefinition;
  page: string;
  question: FormQuestion;
  /** Own PV-Konfiguratoren, by key. */
  configurators: Record<string, string>;
  onChange: (definition: QuestionnaireDefinition) => void;
}) => {
  const t = useT();
  const { kind } = question;
  const change = (patch: Partial<FormQuestion>) =>
    onChange(changeQuestion(definition, question.key, patch));
  const fields = coreFieldsFor(kind);
  const field = question.coreField && CORE_FIELDS[question.coreField];
  const unit = field && "unit" in field ? field.unit : "";
  // Open if there is something in it; afterwards as the person likes it.
  const [isOpen, setIsOpen] = useState(!!question.showIf);

  return (
    <div className="flex flex-col gap-4 border-t border-gray-200 p-3 sm:p-4">
      <TextField
        label={t(TITLE_LABELS[kind] ?? "Frage")}
        value={question.title}
        maxLength={FORM_LIMITS.title}
        rows={kind === "consent" ? 3 : undefined}
        onChange={(title) => change({ title })}
      />
      <TextField
        label={t(kind === "note" ? "Text" : "Hilfe darunter (freiwillig)")}
        value={question.help}
        maxLength={FORM_LIMITS.text}
        rows={kind === "note" ? 4 : 2}
        onChange={(help) => change({ help })}
      />
      {kind !== "contact" && kind !== "note" && kind !== "montage" && (
        <CheckField
          label={t("Pflicht")}
          help={t("Ohne Antwort geht es nicht weiter.")}
          checked={question.required}
          onChange={(required) => change({ required })}
        />
      )}
      <KindFields
        question={question}
        change={change}
        configurators={configurators}
      />
      <details
        open={isOpen}
        onToggle={(event) => setIsOpen(event.currentTarget.open)}
        className="rounded-lg border border-gray-200"
      >
        <summary
          className={`flex min-h-[44px] cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-gray-900 ${focusRing}`}
        >
          {t("Nur manchmal zeigen, Zuordnung, andere Seite")}
        </summary>
        <div className="flex flex-col gap-4 border-t border-gray-200 p-3">
          <div className="text-sm text-gray-900">
            <p className="mb-1">{t("Nur zeigen, wenn …")}</p>
            <ConditionEditor
              value={question.showIf}
              questions={questionsBefore(definition, {
                page,
                question: question.key,
              })}
              add={t("Bedingung hinzufügen")}
              onChange={(showIf) => change({ showIf })}
            />
          </div>
          {fields.length > 0 && (
            <SelectField
              label={t("Diese Antwort ist …")}
              help={
                field
                  ? [
                      t(field.help),
                      unit && t(`Fragen Sie in ${unit}.`),
                      hasOptions(kind) &&
                        t(
                          "Wählen Sie oben bei jeder Antwort, wofür sie steht."
                        ),
                    ]
                      .filter(Boolean)
                      .join(" ")
                  : t(
                      "Damit Kalender, Angebot und Vorlagen damit rechnen können."
                    )
              }
              value={question.coreField}
              empty={t("nichts Besonderes")}
              options={t.all(
                Object.fromEntries(
                  fields.map((key) => [key, CORE_FIELDS[key].label])
                )
              )}
              onChange={(key) =>
                change({
                  ...assignCoreField(question, key as CoreField | ""),
                  ...(key && !question.unit
                    ? {
                        unit:
                          (CORE_FIELDS[key as CoreField] as { unit?: string })
                            .unit ?? "",
                      }
                    : {}),
                })
              }
            />
          )}
          {definition.pages.length > 1 && (
            <SelectField
              label={t("Steht auf")}
              value={page}
              options={Object.fromEntries(
                definition.pages.map((entry, index) => [
                  entry.key,
                  t(pageName(entry, index)),
                ])
              )}
              onChange={(target) =>
                onChange(moveQuestionTo(definition, question.key, target))
              }
            />
          )}
        </div>
      </details>
    </div>
  );
};

export default QuestionSettings;
