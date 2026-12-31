import { ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { PV_OPTION_LIMITS } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import {
  ActionButton,
  CheckField,
  newProvenance,
  ProblemText,
  ProvenanceFields,
  TextField,
} from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { IconButton } from "../OptionsEditor";
import { newExtra, type TypedExtra } from "./optionsDraft";
import { changed, movedUp, type PartProps } from "./parts";
import { useT } from "../../shared/language/useT";

const ExtraFields = ({
  extra,
  isNew,
  field,
  errors,
  onChange,
}: {
  extra: TypedExtra;
  isNew: boolean;
  /** „extras.0“ */
  field: string;
  errors: PartProps["errors"];
  onChange: (patch: Partial<TypedExtra>) => void;
}) => {
  const t = useT();
  const { price } = extra;
  return (
    <>
      <TextField
        label={t("Name")}
        autoFocus={isNew}
        placeholder={t("z. B. Ladestation fürs Auto")}
        maxLength={PV_OPTION_LIMITS.name}
        value={extra.name}
        error={t(errors[`${field}.name`])}
        onChange={(name) => onChange({ name })}
      />
      <TextField
        className="mt-3"
        label={t("Kurze Erklärung (freiwillig)")}
        rows={2}
        maxLength={PV_OPTION_LIMITS.text}
        value={extra.text}
        onChange={(text) => onChange({ text })}
      />
      <CheckField
        label={t("Mit Preis")}
        help={t(
          "Er kommt zum Preis der Anlage dazu. Ohne Preis steht dort, dass die Leistung noch nicht enthalten ist."
        )}
        checked={!!price}
        onChange={(isOn) =>
          onChange({ price: isOn ? { euros: "", ...newProvenance() } : null })
        }
      />
      {price && (
        <div className="flex flex-col gap-3">
          <TextField
            className="max-w-[12rem]"
            label={t("Preis ohne Steuer")}
            unit="€"
            numeric
            value={price.euros}
            error={t(errors[`${field}.price`])}
            onChange={(euros) => onChange({ price: { ...price, euros } })}
          />
          <ProvenanceFields
            value={price}
            errors={{
              source: errors[`${field}.price.source`],
              asOf: errors[`${field}.price.asOf`],
            }}
            onChange={(basis) =>
              onChange({ price: { ...basis, euros: price.euros } })
            }
          />
        </div>
      )}
    </>
  );
};

/** Whatever a customer can add to the system. */
export const ExtrasPart = ({
  draft: { extras },
  errors,
  onChange,
}: PartProps) => {
  const t = useT();
  const [added, setAdded] = useState("");
  return (
    <Card title={t("Zusatzleistungen")}>
      <p className="mb-3 text-sm text-gray-600">
        {t(
          "Ihre Kunden kreuzen sie beim Ergebnis an, zum Beispiel Ladestation, Notstrom oder Blitzschutz."
        )}
      </p>
      <ul className="flex flex-col gap-3">
        {extras.map((extra, index) => {
          const name = extra.name.trim() || t(`Zusatzleistung ${index + 1}`);
          return (
            <li
              key={extra.key}
              className="rounded-lg border border-gray-200 bg-gray-50 p-3"
            >
              <ExtraFields
                extra={extra}
                isNew={extra.key === added}
                field={t(`extras.${index}`)}
                errors={errors}
                onChange={(patch) =>
                  onChange({ extras: changed(extras, extra.key, patch) })
                }
              />
              <div className="mt-1 flex justify-end">
                {index > 0 && (
                  <IconButton
                    icon={ArrowUp}
                    label={t(`${name} nach oben`)}
                    onClick={() => onChange({ extras: movedUp(extras, index) })}
                  />
                )}
                <IconButton
                  icon={Trash2}
                  label={t(`${name} löschen`)}
                  onClick={() =>
                    onChange({
                      extras: extras.filter(({ key }) => key !== extra.key),
                    })
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
      <ProblemText className="mt-2">{t(errors.extras ?? null)}</ProblemText>
      {extras.length < PV_OPTION_LIMITS.extras && (
        <ActionButton
          className="mt-3"
          icon={Plus}
          onClick={() => {
            const extra = newExtra(extras);
            setAdded(extra.key);
            onChange({ extras: [...extras, extra] });
          }}
        >
          {t("Zusatzleistung hinzufügen")}
        </ActionButton>
      )}
    </Card>
  );
};

export default ExtrasPart;
