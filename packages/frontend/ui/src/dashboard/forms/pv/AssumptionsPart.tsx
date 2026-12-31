import {
  PV_ASSUMPTION_KEYS,
  PV_ASSUMPTIONS,
  type PvAssumption,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import {
  CheckField,
  newProvenance,
  ProvenanceFields,
} from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { NumberField } from "../NumberField";
import type { TypedNumber } from "./optionsDraft";
import type { PartProps } from "./parts";

const Assumption = ({
  name,
  value,
  errors,
  onChange,
}: {
  name: PvAssumption;
  value: TypedNumber | null;
  errors: PartProps["errors"];
  onChange: (value: TypedNumber | null) => void;
}) => {
  const { label, unit, help, standard } = PV_ASSUMPTIONS[name];
  const field = `assumptions.${name}`;
  const usual =
    standard === null
      ? "wird aus Verbrauch, Anlage und Speicher berechnet"
      : `${String(standard).replace(".", ",")} ${unit}`;
  return (
    <li className="border-t border-gray-200 py-2 first:border-t-0">
      <CheckField
        label={
          <>
            <span className="font-medium">{label}</span>: eigener Wert
          </>
        }
        help={value ? undefined : `Jetzt: ${usual}`}
        checked={!!value}
        onChange={(isOn) =>
          onChange(isOn ? { value: standard, ...newProvenance() } : null)
        }
      />
      {value && (
        <div className="mb-2 flex flex-col gap-3 sm:pl-8">
          <NumberField
            className="max-w-xs"
            label={label}
            unit={unit}
            help={help}
            value={value.value}
            error={errors[field]}
            onChange={(number) => onChange({ ...value, value: number })}
          />
          <ProvenanceFields
            value={value}
            errors={{
              source: errors[`${field}.source`],
              asOf: errors[`${field}.asOf`],
            }}
            onChange={(basis) => onChange({ ...basis, value: value.value })}
          />
        </div>
      )}
    </li>
  );
};

/** The numbers behind yield and savings, each with where it comes from. */
export const AssumptionsPart = ({
  draft: { assumptions },
  errors,
  onChange,
}: PartProps) => (
  <Card title="Annahmen">
    <p className="mb-2 text-sm text-gray-600">
      Damit rechnet der Konfigurator Ertrag und Ersparnis aus. Quelle und Stand
      Ihrer Werte sehen auch die Besucher.
    </p>
    <ul>
      {PV_ASSUMPTION_KEYS.map((key) => (
        <Assumption
          key={key}
          name={key}
          value={assumptions[key]}
          errors={errors}
          onChange={(value) =>
            onChange({ assumptions: { ...assumptions, [key]: value } })
          }
        />
      ))}
    </ul>
  </Card>
);

export default AssumptionsPart;
