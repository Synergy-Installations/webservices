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
import { useId, useState } from "react";
import {
  findPostalCode,
  PV_SITUATIONS,
  type PvSituation,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { ChoiceCards, inputClass, Question, usePvTexts } from "./fields";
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
          {t("building.postalCodeHint")}
        </p>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={4}
          value={draft ?? plan.postalCode}
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            setDraft(event.target.value);
            onChange({ postalCode: findPostalCode(event.target.value) });
          }}
          onBlur={() => setDraft(null)}
          className={inputClass}
        />
      </div>
    </>
  );
};
