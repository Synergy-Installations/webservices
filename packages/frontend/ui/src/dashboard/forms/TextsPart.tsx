import {
  FORM_LIMITS,
  type QuestionnaireDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  BUTTON_KEYS,
  BUTTON_LABELS,
  FORM_LANGUAGES,
  type FormLanguage,
  standardText,
} from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { SelectField, TextField } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { useT } from "../shared/language/useT";

/** Language, heading and the words on the buttons. */
export const TextsPart = ({
  definition,
  onChange,
}: {
  definition: QuestionnaireDefinition;
  onChange: (patch: Partial<QuestionnaireDefinition>) => void;
}) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      <Card title={t("Überschrift und Sprache")}>
        <div className="flex flex-col gap-4">
          <TextField
            label={t("Überschrift")}
            help={t("Steht auf jeder Seite ganz oben.")}
            value={definition.title}
            maxLength={FORM_LIMITS.title}
            onChange={(title) => onChange({ title })}
          />
          <TextField
            label={t("Text darunter (freiwillig)")}
            rows={3}
            value={definition.intro}
            maxLength={FORM_LIMITS.text}
            onChange={(intro) => onChange({ intro })}
          />
          <SelectField
            label={t("Sprache")}
            help={t(
              "Für Knöpfe, Hinweise und die E-Mail. Ihre eigenen Texte bleiben, wie Sie sie schreiben. Für zwei Sprachen machen Sie eine Kopie."
            )}
            value={definition.language}
            options={t.all(FORM_LANGUAGES)}
            onChange={(language) =>
              onChange({ language: language as FormLanguage })
            }
          />
        </div>
      </Card>
      <Card title={t("Knöpfe")}>
        <p className="mb-3 text-sm text-gray-600">
          {t("Leer lassen, dann steht dort, was im Feld grau zu sehen ist.")}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {BUTTON_KEYS.map((key) => (
            <TextField
              key={key}
              label={t(BUTTON_LABELS[key])}
              placeholder={standardText(definition.language, key)}
              maxLength={80}
              value={definition.buttons[key] ?? ""}
              onChange={(text) => {
                const { [key]: _old, ...others } = definition.buttons;
                onChange({
                  buttons: text ? { ...others, [key]: text } : others,
                });
              }}
            />
          ))}
        </div>
      </Card>
    </div>
  );
};

export default TextsPart;
