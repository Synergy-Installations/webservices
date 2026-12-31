import { ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { PV_OPTION_LIMITS } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import {
  ActionButton,
  CheckField,
  Hint,
  ProblemText,
  TextField,
} from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { NumberField } from "../NumberField";
import { IconButton } from "../OptionsEditor";
import { newModule } from "./optionsDraft";
import { changed, movedUp, type PartProps } from "./parts";
import { useT } from "../../shared/language/useT";

const Modules = ({ draft: { modules }, errors, onChange }: PartProps) => {
  const t = useT();
  /** A new one is there to be typed into. */
  const [added, setAdded] = useState("");
  return (
    <Card title={t("Module")}>
      <p className="mb-3 text-sm text-gray-600">
        {t(
          "Ihre Kunden wählen eines davon aus. Das erste ist schon ausgewählt. Ohne Module tragen sie die Leistung selbst ein."
        )}
      </p>
      <ul className="flex flex-col gap-3">
        {modules.map((module, index) => {
          const name = module.name.trim() || t(`Modul ${index + 1}`);
          return (
            <li
              key={module.key}
              className="rounded-lg border border-gray-200 bg-gray-50 p-3"
            >
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
                <TextField
                  label={t("Name")}
                  autoFocus={module.key === added}
                  placeholder={t("z. B. Hersteller und Typ")}
                  maxLength={PV_OPTION_LIMITS.name}
                  value={module.name}
                  error={t(errors[`modules.${index}.name`])}
                  onChange={(value) =>
                    onChange({
                      modules: changed(modules, module.key, { name: value }),
                    })
                  }
                />
                <NumberField
                  label={t("Leistung")}
                  unit={t("Wp")}
                  value={module.wp}
                  error={t(errors[`modules.${index}.wp`])}
                  onChange={(wp) =>
                    onChange({ modules: changed(modules, module.key, { wp }) })
                  }
                />
              </div>
              <div className="mt-1 flex justify-end">
                {index > 0 && (
                  <IconButton
                    icon={ArrowUp}
                    label={t(`${name} nach oben`)}
                    onClick={() =>
                      onChange({ modules: movedUp(modules, index) })
                    }
                  />
                )}
                <IconButton
                  icon={Trash2}
                  label={t(`${name} löschen`)}
                  onClick={() =>
                    onChange({
                      modules: modules.filter(({ key }) => key !== module.key),
                    })
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
      <ProblemText className="mt-2">{t(errors.modules ?? null)}</ProblemText>
      {modules.length < PV_OPTION_LIMITS.modules && (
        <ActionButton
          className="mt-3"
          icon={Plus}
          onClick={() => {
            const next = newModule(modules);
            setAdded(next.key);
            onChange({ modules: [...modules, next] });
          }}
        >
          {t("Modul hinzufügen")}
        </ActionButton>
      )}
    </Card>
  );
};

const Storage = ({ draft: { storage }, errors, onChange }: PartProps) => {
  const t = useT();
  const { isOffered, sizes } = storage;
  const [isAdded, setIsAdded] = useState(false);
  const change = (next: (number | null)[]) =>
    onChange({ storage: { isOffered, sizes: next } });
  return (
    <Card title={t("Speicher")}>
      <CheckField
        label={t("Wir bieten Speicher an")}
        checked={isOffered}
        onChange={(isOn) => onChange({ storage: { sizes, isOffered: isOn } })}
      />
      {isOffered && (
        <>
          <p className="mb-3 text-sm text-gray-600">
            {t(
              "Tragen Sie die Größen ein, die es bei Ihnen gibt. Ohne Größen stellt der Kunde jede beliebige ein."
            )}
          </p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sizes.map((size, index) => (
              // The place is all that tells them apart.
              <li key={index} className="flex items-end gap-1">
                <NumberField
                  className="min-w-0 grow"
                  label={t(`Größe ${index + 1}`)}
                  unit="kWh"
                  autoFocus={isAdded && index === sizes.length - 1}
                  value={size}
                  onChange={(value) =>
                    change(sizes.map((old, i) => (i === index ? value : old)))
                  }
                />
                <IconButton
                  icon={Trash2}
                  label={t(`Größe ${index + 1} löschen`)}
                  onClick={() => {
                    setIsAdded(false);
                    change(sizes.filter((_, i) => i !== index));
                  }}
                />
              </li>
            ))}
          </ul>
          <ProblemText className="mt-2">
            {t(errors["storage.sizes"] ?? null)}
          </ProblemText>
          {sizes.length < PV_OPTION_LIMITS.storageSizes && (
            <ActionButton
              className="mt-3"
              icon={Plus}
              onClick={() => {
                setIsAdded(true);
                change([...sizes, null]);
              }}
            >
              {t("Größe hinzufügen")}
            </ActionButton>
          )}
        </>
      )}
      {!isOffered && (
        <Hint>{t("Der Konfigurator rechnet dann immer ohne Speicher.")}</Hint>
      )}
    </Card>
  );
};

export const OfferPart = (props: PartProps) => (
  <div className="flex flex-col gap-4">
    <Modules {...props} />
    <Storage {...props} />
  </div>
);

export default OfferPart;
