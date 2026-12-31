"use client";

import { clsx } from "clsx";
import {
  consumptionOf,
  estimateConsumption,
} from "@com.synergy/frontend-backend-dashboard/pvEnergy";
import {
  BUILDING_HEAT_DEMAND,
  PV_E_CARS,
  PV_HEATINGS,
  PV_LIMITS,
  type PvPlan,
  USUAL_ANSWERS,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  ChoiceCards,
  ChoicePills,
  NumberField,
  Question,
  textButton,
  usePvFormats,
  usePvTexts,
} from "./fields";
import { usePvSetup } from "./setup";
import type { StepProps } from "./steps";

const STATES = Object.keys(
  BUILDING_HEAT_DEMAND
) as (keyof typeof BUILDING_HEAT_DEMAND)[];

export const ConsumptionStep = ({ plan, onChange }: StepProps) => {
  const t = usePvTexts();
  const { isNarrow } = usePvSetup();
  const formats = usePvFormats();
  const kwh = (value: number) =>
    t("units.kwh", { value: formats.number(value) });

  /** A typed total grows and shrinks with the answers about heating and car. */
  const answer = (changes: Partial<PvPlan>): void => {
    if (plan.consumptionKwh === null) {
      onChange(changes);
      return;
    }
    const difference =
      estimateConsumption({ ...plan, ...changes }).total -
      estimateConsumption(plan).total;
    const total = Math.round(plan.consumptionKwh + difference);
    onChange({ ...changes, consumptionKwh: total > 0 ? total : null });
  };

  const estimate = estimateConsumption(plan);
  const heatPump =
    plan.heating === "heatPump" || plan.heating === "heatPumpPlanned";
  const parts = [
    estimate.heating > 0
      ? t("consumption.heatingPart", { value: kwh(estimate.heating) })
      : "",
    estimate.eCar > 0
      ? t("consumption.eCarPart", { value: kwh(estimate.eCar) })
      : "",
  ].filter(Boolean);

  return (
    <>
      <Question title={t("consumption.heating")}>
        <ChoiceCards
          className={clsx(
            "grid-cols-[repeat(2,minmax(0,1fr))]",
            !isNarrow && "md:grid-cols-[repeat(4,minmax(0,1fr))]"
          )}
          choices={PV_HEATINGS.map((heating) => ({
            value: heating,
            title: t(`heatings.${heating}.title`),
            text: t(`heatings.${heating}.text`),
          }))}
          value={plan.heating}
          onChange={(heating) =>
            answer({
              heating,
              heatedAreaM2: plan.heatedAreaM2 || USUAL_ANSWERS.heatedAreaM2,
              heatDemand: plan.heatDemand || USUAL_ANSWERS.heatDemand,
              heatingKwh: plan.heatingKwh || USUAL_ANSWERS.heatingKwh,
            })
          }
        />
        {heatPump && (
          <div className="mt-4 rounded-2xl bg-synergy-light-grey/40 p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
              <NumberField
                label={t("consumption.heatedArea")}
                unit="m²"
                value={plan.heatedAreaM2 || null}
                max={PV_LIMITS.heatedAreaM2}
                onChange={(value) => answer({ heatedAreaM2: value ?? 0 })}
              />
              <NumberField
                label={t("consumption.heatDemand")}
                unit={t("consumption.heatDemandUnit")}
                wideUnit
                value={plan.heatDemand || null}
                max={PV_LIMITS.heatDemand}
                onChange={(value) => answer({ heatDemand: value ?? 0 })}
              />
            </div>
            <p className="mb-3 mt-4 text-sm text-synergy-dark-grey/75">
              {t("consumption.heatDemandHint")}
            </p>
            <ChoicePills
              label={t("consumption.heatDemand")}
              choices={STATES.map((state) => ({
                value: state,
                title: t(`heatDemands.${state}`),
              }))}
              value={
                STATES.find(
                  (state) => BUILDING_HEAT_DEMAND[state] === plan.heatDemand
                ) ?? null
              }
              onChange={(state) =>
                answer({ heatDemand: BUILDING_HEAT_DEMAND[state] })
              }
            />
          </div>
        )}
        {plan.heating === "electric" && (
          <div className="mt-4 rounded-2xl bg-synergy-light-grey/40 p-4 sm:p-5">
            <div className="max-w-sm">
              <NumberField
                label={t("consumption.heatingKwh")}
                unit="kWh"
                value={plan.heatingKwh || null}
                max={PV_LIMITS.heatingKwh}
                onChange={(value) => answer({ heatingKwh: value ?? 0 })}
              />
            </div>
          </div>
        )}
      </Question>

      <Question title={t("consumption.eCar")}>
        <ChoicePills
          label={t("consumption.eCar")}
          choices={PV_E_CARS.map((eCar) => ({
            value: eCar,
            title: t(`eCars.${eCar}`),
          }))}
          value={plan.eCar}
          onChange={(eCar) =>
            answer({ eCar, eCarKm: plan.eCarKm || USUAL_ANSWERS.eCarKm })
          }
        />
        {plan.eCar !== "no" && (
          <div className="mt-4 rounded-2xl bg-synergy-light-grey/40 p-4 sm:p-5">
            <div className="max-w-sm">
              <NumberField
                label={t("consumption.eCarKm")}
                unit="km"
                value={plan.eCarKm || null}
                max={PV_LIMITS.eCarKm}
                onChange={(value) => answer({ eCarKm: value ?? 0 })}
              />
            </div>
          </div>
        )}
      </Question>

      <Question
        title={t("consumption.total")}
        hint={t("consumption.totalHint")}
      >
        <div className="max-w-sm">
          <NumberField
            label={t("consumption.total")}
            labelHidden
            unit="kWh"
            value={consumptionOf(plan).total}
            max={PV_LIMITS.consumptionKwh}
            onChange={(value) => onChange({ consumptionKwh: value || null })}
          />
        </div>
        <p className="mt-3 text-sm text-synergy-dark-grey">
          {parts.length > 0
            ? t("consumption.estimateParts", {
                value: kwh(estimate.total),
                parts: [
                  t("consumption.household", { value: kwh(estimate.base) }),
                  ...parts,
                ].join(", "),
              })
            : t("consumption.estimate", { value: kwh(estimate.total) })}
        </p>
        {plan.consumptionKwh !== null && (
          <button
            type="button"
            className={`${textButton} mt-2`}
            onClick={() => onChange({ consumptionKwh: null })}
          >
            {t("consumption.useEstimate")}
          </button>
        )}
      </Question>
    </>
  );
};
