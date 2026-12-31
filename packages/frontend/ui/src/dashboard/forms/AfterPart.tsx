import { useState } from "react";
import type { FormChoices } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import {
  type AfterForm,
  FORM_LIMITS,
  type FormMail,
  type QuestionnaireDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { isHttpsAddress } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { standardText } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { isEmail } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { CheckField, Choice, SelectField, TextField } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { useT } from "../shared/language/useT";

const addressesIn = (text: string): string[] =>
  Array.from(new Set(text.split(/[\s,;]+/).filter(Boolean)));

/** Keeps what is typed; hands on the addresses in it. */
const Recipients = ({
  value,
  onChange,
}: {
  value: string[];
  onChange: (value: string[]) => void;
}) => {
  const t = useT();
  const [typed, setTyped] = useState(value.join("\n"));
  const addresses = addressesIn(typed);
  const wrong = addresses.find((address) => !isEmail(address));
  const tooMany = addresses.length > FORM_LIMITS.recipients;
  return (
    <TextField
      label={t("Wer im Büro eine E-Mail bekommt")}
      help={t("Eine Adresse je Zeile. Leer: die Büro-Adresse Ihrer Firma.")}
      rows={3}
      value={typed}
      error={t(
        tooMany
          ? `Höchstens ${FORM_LIMITS.recipients} Adressen.`
          : wrong && !typed.endsWith(wrong)
            ? `„${wrong}“ ist keine E-Mail-Adresse.`
            : undefined
      )}
      onChange={(text) => {
        setTyped(text);
        onChange(addressesIn(text).slice(0, FORM_LIMITS.recipients));
      }}
    />
  );
};

/** What happens when somebody sent it. */
export const AfterPart = ({
  definition,
  choices,
  onChange,
}: {
  definition: QuestionnaireDefinition;
  choices: FormChoices;
  onChange: (patch: Partial<QuestionnaireDefinition>) => void;
}) => {
  const t = useT();
  const { after, mail, language } = definition;
  const changeAfter = (patch: Partial<AfterForm>) =>
    onChange({ after: { ...after, ...patch } });
  const changeMail = (patch: Partial<FormMail>) =>
    onChange({ mail: { ...mail, ...patch } });
  const isRedirect = after.kind === "redirect";
  return (
    <div className="flex flex-col gap-4">
      <Card title={t("Was der Kunde danach sieht")}>
        <div className="flex flex-col gap-4">
          <Choice
            label={t("Was der Kunde danach sieht")}
            options={{ thanks: t("Dankeseite"), redirect: t("Weiterleitung") }}
            value={after.kind}
            onChange={(kind) => changeAfter({ kind })}
          />
          {!isRedirect && (
            <>
              <TextField
                label={t("Überschrift")}
                placeholder={standardText(language, "thanksTitle")}
                value={after.title}
                maxLength={FORM_LIMITS.title}
                onChange={(title) => changeAfter({ title })}
              />
              <TextField
                label={t("Text")}
                placeholder={standardText(language, "thanksText")}
                rows={3}
                value={after.text}
                maxLength={FORM_LIMITS.text}
                onChange={(text) => changeAfter({ text })}
              />
            </>
          )}
          <TextField
            label={t(
              isRedirect
                ? "Zu dieser Adresse"
                : "Knopf zu dieser Adresse (freiwillig)"
            )}
            placeholder="https://www.example.com/danke"
            help={t(
              isRedirect
                ? "Der Kunde kommt nach dem Absenden gleich dorthin."
                : undefined
            )}
            error={t(
              after.url && !isHttpsAddress(after.url)
                ? "Bitte eine Adresse, die mit https:// beginnt."
                : undefined
            )}
            value={after.url}
            maxLength={500}
            onChange={(url) => changeAfter({ url })}
          />
        </div>
      </Card>
      <Card title={t("E-Mail an den Kunden")}>
        <CheckField
          label={t("Nach dem Absenden eine E-Mail schicken")}
          checked={mail.toCustomer}
          onChange={(toCustomer) => changeMail({ toCustomer })}
        />
        {mail.toCustomer && (
          <div className="mt-2 flex flex-col gap-4">
            <TextField
              label={t("Betreff")}
              placeholder={t(
                language === "en"
                  ? "Your request to {company}"
                  : "Ihre Anfrage bei {company}"
              )}
              help={t("{company} wird zum Namen Ihrer Firma.")}
              value={mail.subject}
              maxLength={FORM_LIMITS.title}
              onChange={(subject) => changeMail({ subject })}
            />
            <TextField
              label={t("Text")}
              rows={4}
              help={t("Leer: eine kurze Bestätigung.")}
              value={mail.text}
              maxLength={FORM_LIMITS.text}
              onChange={(text) => changeMail({ text })}
            />
            <CheckField
              label={t("Mit Einladung ins Dashboard")}
              help={t(
                "Der Kunde legt sich mit einem Knopf ein Konto an und sieht dann, wie es weitergeht."
              )}
              checked={mail.withInvitation}
              onChange={(withInvitation) => changeMail({ withInvitation })}
            />
          </div>
        )}
      </Card>
      <Card title={t("Im Büro")}>
        <div className="flex flex-col gap-4">
          <Recipients
            value={definition.recipients}
            onChange={(recipients) => onChange({ recipients })}
          />
          <SelectField
            label={t("Vorlage für die Schritte")}
            value={definition.template}
            empty={t("die Vorlage, die passt")}
            options={Object.fromEntries(
              choices.templates.map(({ key, name }) => [key, name])
            )}
            onChange={(template) => onChange({ template })}
          />
          <TextField
            label={t("Quelle")}
            help={t(
              "Steht bei der Anfrage unter „Eingegangen über“ und in der Auswertung. Leer: der Name des Fragebogens."
            )}
            value={definition.sourceName}
            maxLength={80}
            onChange={(sourceName) => onChange({ sourceName })}
          />
          <fieldset>
            <legend className="text-sm text-gray-900">
              {t("Wer immer dabei ist")}
            </legend>
            <p className="text-sm text-gray-600">
              {t("Zusätzlich zu denen, die bei jeder Anfrage dabei sind.")}
            </p>
            {choices.people.length ? (
              <ul className="mt-1 max-h-64 overflow-y-auto">
                {choices.people.map(({ id, name }) => (
                  <li key={id}>
                    <CheckField
                      label={name}
                      checked={definition.participants.includes(id)}
                      onChange={(isIn) =>
                        onChange({
                          participants: isIn
                            ? [...definition.participants, id]
                            : definition.participants.filter(
                                (person) => person !== id
                              ),
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-gray-600">
                {t("Es gibt noch niemanden zum Auswählen.")}
              </p>
            )}
          </fieldset>
        </div>
      </Card>
    </div>
  );
};

export default AfterPart;
