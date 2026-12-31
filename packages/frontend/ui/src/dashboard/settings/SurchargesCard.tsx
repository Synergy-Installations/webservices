import {
  DurationSurcharges,
  ROOF_TYPES,
} from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import {
  Surcharge,
  SURCHARGE_LABELS,
  SURCHARGE_LIMITS,
  SurchargeLimit,
} from "@com.synergy/frontend-backend-dashboard/montageSettingsForm";
import { Card } from "../shared/page/Card";
import { NumberInput } from "./NumberInput";
import { useT } from "../shared/language/useT";

type SurchargeField = Surcharge | SurchargeLimit;

/** As typed: numbers stay text until they are saved. */
export interface SurchargesDraft extends Record<SurchargeField, string> {
  roofTypes: { type: string; days: string }[];
}

const typed = (value: number) => String(value).replace(".", ",");
const FIELDS = [
  ...Object.keys(SURCHARGE_LABELS),
  ...Object.keys(SURCHARGE_LIMITS),
] as SurchargeField[];

export const surchargesDraftOf = (
  surcharges: DurationSurcharges
): SurchargesDraft => ({
  roofTypes: surcharges.roofTypes.map(({ type, days }) => ({
    type,
    days: typed(days),
  })),
  ...(Object.fromEntries(
    FIELDS.map((name) => [name, typed(surcharges[name])])
  ) as Record<SurchargeField, string>),
});

/** „Zuschläge nach Aufwand“: days that difficult work adds for one team. */
export const SurchargesCard = ({
  draft,
  error,
  onChange,
}: {
  draft: SurchargesDraft;
  error?: string;
  onChange: (draft: SurchargesDraft) => void;
}) => {
  const t = useT();
  const days = (name: Surcharge, help?: string) => (
    <NumberInput
      label={t(SURCHARGE_LABELS[name])}
      unit={t("Tage")}
      help={t(help)}
      value={draft[name]}
      onChange={(value) => onChange({ ...draft, [name]: value })}
    />
  );
  const limit = (name: SurchargeLimit) => (
    <NumberInput
      label={t(SURCHARGE_LIMITS[name].label)}
      unit={t(SURCHARGE_LIMITS[name].unit)}
      value={draft[name]}
      onChange={(value) => onChange({ ...draft, [name]: value })}
    />
  );

  return (
    <Card title={t("Zuschläge nach Aufwand")}>
      <p className="mb-3 max-w-prose text-sm text-gray-600">
        {t(
          "So viel länger braucht ein Team. Halbe Tage sind möglich (0,5), am Ende wird auf ganze Tage aufgerundet. 0 heißt: zählt nicht."
        )}
      </p>
      <div className="flex flex-col gap-3">
        {days("steepRoof")}
        {limit("steepFromDegrees")}
        {days("highBuilding")}
        {limit("highFromMeters")}
        {days("storage")}
        {days("wallbox")}
        {days(
          "hardCabling",
          t(
            "Danach fragt der Fragebogen nicht: Das Büro hakt es beim Planen an."
          )
        )}
        {days("dismantling", t("Auch das hakt das Büro an."))}
      </div>
      <details className="mt-3 border-t border-gray-100 pt-3">
        <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-gray-900">
          {t("Nach Untergrund")}
        </summary>
        <p className="mb-3 text-sm text-gray-600">
          {t("Bei mehreren zählt der aufwendigste.")}
        </p>
        <div className="flex flex-col gap-3">
          {draft.roofTypes.map(({ type, days: value }) => (
            <NumberInput
              key={type}
              label={
                t(ROOF_TYPES.find((roof) => roof.type === type)?.label) ?? type
              }
              unit={t("Tage")}
              value={value}
              onChange={(next) =>
                onChange({
                  ...draft,
                  roofTypes: draft.roofTypes.map((roof) =>
                    roof.type === type ? { type, days: next } : roof
                  ),
                })
              }
            />
          ))}
        </div>
      </details>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </Card>
  );
};

export default SurchargesCard;
