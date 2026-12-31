"use client";

import { Plus, Trash2 } from "lucide-react";
import { MAX_WEBSITES } from "@com.synergy/frontend-backend-dashboard/forms/embed";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useSetupDraft } from "../builder/useSetupDraft";
import { ActionButton, TextField } from "../offers/fields";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Websites and data protection page: what holds for all questionnaires. */
export const FormSettings = () => {
  const t = useT();
  const { query, value, change, errors, row } = useSetupDraft("forms");
  const { isOn } = useFeatures();
  if (!value) return <SettingsLoading query={query} />;
  const { websites } = value;
  const put = (next: string[]) => change({ ...value, websites: next });
  return (
    <div className="flex flex-col gap-4">
      <Card title={t("Datenschutz")}>
        <TextField
          label={t("Adresse Ihrer Datenschutzseite")}
          placeholder="https://www.example.com/datenschutz"
          help={t(
            "Steht als Link unter jedem Fragebogen und bei der Zustimmung. Ohne sie geht kein Fragebogen online."
          )}
          value={value.privacyUrl}
          maxLength={500}
          error={t(errors.privacyUrl)}
          onChange={(privacyUrl) => change({ ...value, privacyUrl })}
        />
        <p className="mt-4 max-w-prose text-sm text-gray-700">
          {t(
            "Für die Angaben in Ihren Fragebögen ist Ihre Firma verantwortlich, nicht die Plattform. Ihre Datenschutzseite muss sagen, welche Daten Sie mit dem Fragebogen erheben, wofür Sie sie brauchen und wie lange Sie sie aufheben. Fragen Sie nur, was Sie für die Anfrage brauchen."
          )}
        </p>
      </Card>
      {isOn("questionnaireEmbed") && (
        <Card title={t("Ihre Websites")}>
          <p className="mb-3 max-w-prose text-sm text-gray-600">
            {t(
              "Nur auf diesen Websites können Fragebögen eingebettet werden. Welcher Fragebogen wo steht, wählen Sie beim Fragebogen selbst."
            )}
          </p>
          <ul className="flex flex-col gap-3">
            {websites.map((website, index) => (
              // While it is typed, only the place says which one it is.
              // eslint-disable-next-line react/no-array-index-key
              <li key={index} className="flex items-start gap-1">
                <TextField
                  className="flex-1"
                  hideLabel
                  label={t(`Website ${index + 1}`)}
                  placeholder="www.example.com"
                  value={website}
                  maxLength={253}
                  error={t(errors[`websites.${index}`])}
                  onChange={(text) =>
                    put(websites.map((old, at) => (at === index ? text : old)))
                  }
                />
                <button
                  type="button"
                  onClick={() => put(websites.filter((_, at) => at !== index))}
                  className={buttonClasses("quiet", "px-2.5")}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">
                    {t(`${website || `Website ${index + 1}`} entfernen`)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {websites.length < MAX_WEBSITES && (
            <ActionButton
              variant={websites.length ? "quiet" : "secondary"}
              icon={Plus}
              className={websites.length ? "mt-2" : ""}
              onClick={() => put([...websites, ""])}
            >
              {t("Website hinzufügen")}
            </ActionButton>
          )}
        </Card>
      )}
      <SaveRow {...row} />
    </div>
  );
};

export default FormSettings;
