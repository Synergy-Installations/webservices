import {
  PV_COUNTRY_KEYS,
  type PvCountry,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { countryName } from "../../../pvConfigurator/setup";
import { CheckField, SelectField, TextField } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import type { PartProps } from "./parts";
import { useT } from "../../shared/language/useT";

const NAMES = Object.fromEntries(
  PV_COUNTRY_KEYS.map((country) => [country, countryName(country, "de")])
) as Record<PvCountry, string>;

/** What it is called and where the company works. */
export const GeneralPart = ({
  name,
  onName,
  draft,
  errors,
  onChange,
}: PartProps & { name: string; onName: (name: string) => void }) => {
  const t = useT();
  const [home, ...others] = draft.countries;
  return (
    <div className="flex flex-col gap-4">
      <Card title={t("Name")}>
        <TextField
          className="max-w-md"
          label={t("Name")}
          help={t("Er steht auch in der Anfrage.")}
          value={name}
          maxLength={80}
          error={t(errors.name)}
          onChange={onName}
        />
      </Card>
      <Card title={t("Wo Sie arbeiten")}>
        <SelectField
          className="max-w-xs"
          label={t("Land")}
          options={t.all(NAMES)}
          value={home}
          error={t(errors.countries)}
          onChange={(country) =>
            onChange({
              countries: [
                country as PvCountry,
                ...others.filter((other) => other !== country),
              ],
            })
          }
        />
        <fieldset className="mt-4">
          <legend className="text-sm text-gray-900">{t("Auch in")}</legend>
          <div className="grid gap-x-4 sm:grid-cols-3">
            {PV_COUNTRY_KEYS.filter((country) => country !== home).map(
              (country) => (
                <CheckField
                  key={country}
                  label={t(NAMES[country])}
                  checked={others.includes(country)}
                  onChange={(isOn) =>
                    onChange({
                      countries: isOn
                        ? [...draft.countries, country]
                        : draft.countries.filter((other) => other !== country),
                    })
                  }
                />
              )
            )}
          </div>
        </fieldset>
        <p className="mt-2 text-sm text-gray-600">
          {t(
            "Das Luftbild zum Einzeichnen gibt es nur für Österreich. Überall sonst tragen Ihre Kunden die Maße des Daches ein."
          )}
        </p>
        <TextField
          className="mt-4"
          label={t("Nur in diesen Postleitzahlen (freiwillig)")}
          help={t(
            `Anfänge genügen, mit Beistrich getrennt: „80, 81“ gilt für alles von 8000 bis 8199. Für ein anderes Land als ${NAMES[home]} das Kürzel davor, zum Beispiel „DE 88“. Leer: überall.`
          )}
          value={draft.regions}
          error={t(errors.regions)}
          onChange={(regions) => onChange({ regions })}
        />
        <p className="mt-2 text-sm text-gray-600">
          {t(
            "Wer weiter weg wohnt, sieht einen Hinweis und keinen Preis. Anfragen kann er trotzdem."
          )}
        </p>
      </Card>
    </div>
  );
};

export default GeneralPart;
