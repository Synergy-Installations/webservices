"use client";

import {
  Building2,
  Factory,
  House,
  Landmark,
  type LucideIcon,
  SunMedium,
  Tractor,
} from "lucide-react";
import { useLocale } from "next-intl";
import { useId, useState } from "react";
import { isInRegion } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import {
  findPostalCode,
  isPostalCode,
  PV_COUNTRIES,
  PV_SITUATIONS,
  type PvSituation,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  ChoiceCards,
  ChoicePills,
  inputClass,
  Notice,
  Question,
  usePvTexts,
} from "./fields";
import { countryName, hasMap, usePvSetup } from "./setup";
import type { StepProps } from "./steps";

const ICONS: Record<PvSituation, LucideIcon> = {
  house: House,
  apartment: SunMedium,
  property: Building2,
  business: Factory,
  farm: Tractor,
  other: Landmark,
};

export const BuildingStep = ({ plan, onChange }: StepProps) => {
  const t = usePvTexts();
  const id = useId();
  /** What is being typed; null while the field is not in use. */
  const [draft, setDraft] = useState<string | null>(null);
  const locale = useLocale();
  const { options } = usePvSetup();
  const { own } = plan;
  const country = own?.country ?? "AT";
  const hint = options?.regions.length
    ? "postalCodeRegion"
    : hasMap(plan)
      ? "postalCodeHint"
      : "postalCodeOnly";

  return (
    <>
      <Question title={t("building.situation")}>
        <ChoiceCards
          choices={PV_SITUATIONS.map((situation) => {
            const Icon = ICONS[situation];
            return {
              value: situation,
              title: t(`situations.${situation}.title`),
              text: t(`situations.${situation}.text`),
              picture: <Icon aria-hidden="true" className="h-8 w-8" />,
            };
          })}
          value={plan.situation}
          onChange={(situation) => onChange({ situation })}
        />
      </Question>
      {own && options && options.countries.length > 1 && (
        <Question title={t("building.country")}>
          <ChoicePills
            label={t("building.country")}
            choices={options.countries.map((value) => ({
              value,
              title: countryName(value, locale),
            }))}
            value={country}
            onChange={(value) =>
              onChange({ own: { ...own, country: value }, postalCode: "" })
            }
          />
        </Question>
      )}
      <div className="mt-8 max-w-xs">
        <label
          htmlFor={id}
          className="block text-lg font-bold text-synergy-dark-grey"
        >
          {t("building.postalCode")}
        </label>
        <p
          id={`${id}-hint`}
          className="mb-3 mt-1 text-sm text-synergy-dark-grey/75"
        >
          {t(`building.${hint}`)}
        </p>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={PV_COUNTRIES[country]}
          value={draft ?? plan.postalCode}
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            setDraft(event.target.value);
            const typed = event.target.value.trim();
            onChange({
              postalCode: own
                ? isPostalCode(typed, country)
                  ? typed
                  : ""
                : findPostalCode(typed),
            });
          }}
          onBlur={() => setDraft(null)}
          className={inputClass}
        />
      </div>
      {options && !isInRegion(options, plan) && (
        <div className="mt-4">
          <Notice>{t("building.outside")}</Notice>
        </div>
      )}
    </>
  );
};
