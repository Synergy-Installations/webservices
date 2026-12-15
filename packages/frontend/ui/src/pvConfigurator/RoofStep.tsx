"use client";

import { clsx } from "clsx";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { areaKwp } from "@com.synergy/frontend-backend-dashboard/pvEnergy";
import {
  newPvArea,
  PV_LIMITS,
  type PvArea,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { compassPoint } from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { AreaEditor } from "./AreaEditor";
import {
  checkboxClass,
  secondaryButton,
  usePvFormats,
  usePvTexts,
} from "./fields";
import { MountPicture } from "./pictures";
import { areasOf, type StepProps } from "./steps";

const numberOf = (area: PvArea): number => Number(area.id.split("-")[1]) || 0;

/** All areas below each other; one at a time is open for changes. */
export const RoofStep = ({ plan, onChange }: StepProps) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const areas = areasOf(plan);
  const [openId, setOpenId] = useState<string | null>(
    () => (areas.find((area) => areaKwp(area) <= 0) ?? areas[0]).id
  );

  const change = (id: string, changes: Partial<PvArea>): void =>
    onChange({
      areas: areas.map((area) =>
        area.id === id ? { ...area, ...changes } : area
      ),
    });

  const add = (): void => {
    const last = areas[areas.length - 1];
    const added = {
      ...newPvArea(`area-${Math.max(...areas.map(numberOf)) + 1}`, last.mount),
      covering: last.covering,
      tilt: last.tilt,
    };
    onChange({ areas: [...areas, added] });
    setOpenId(added.id);
  };

  return (
    <div className="mt-8 space-y-4">
      {areas.map((area, index) => {
        const open = area.id === openId;
        const number = index + 1;
        const kwp = areaKwp(area);
        return (
          <section
            key={area.id}
            aria-label={t("roof.area", { number })}
            className={clsx(
              "rounded-2xl border-2",
              open ? "border-synergy-light-blue" : "border-synergy-light-grey"
            )}
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:px-5">
              <button
                type="button"
                aria-expanded={open}
                aria-label={t(open ? "roof.close" : "roof.edit", { number })}
                onClick={() => setOpenId(open ? null : area.id)}
                className="flex min-w-0 grow basis-56 items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40"
              >
                <MountPicture mount={area.mount} />
                <span className="min-w-0 grow">
                  <span className="block font-black text-synergy-dark-grey">
                    {t("roof.area", { number })}
                  </span>
                  <span className="block text-sm text-synergy-dark-grey/75">
                    {[
                      t(`mounts.${area.mount}`),
                      t(`directions.${compassPoint(area.azimuth)}`),
                      kwp > 0
                        ? t("units.kwp", { value: formats.number(kwp, 1) })
                        : t("roof.noSize"),
                    ].join(" · ")}
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={clsx(
                    "h-5 w-5 shrink-0 text-synergy-light-blue transition-transform",
                    open && "rotate-180"
                  )}
                />
              </button>
              {areas.length > 1 && (
                <div className="flex items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-synergy-dark-grey">
                    <input
                      type="checkbox"
                      checked={area.active}
                      onChange={(event) =>
                        change(area.id, { active: event.target.checked })
                      }
                      className={clsx(checkboxClass, "h-5 w-5")}
                    />
                    {t("roof.active")}
                  </label>
                  <button
                    type="button"
                    aria-label={t("roof.remove", { number })}
                    title={t("roof.remove", { number })}
                    onClick={() =>
                      onChange({
                        areas: areas.filter(({ id }) => id !== area.id),
                      })
                    }
                    className="flex h-10 w-10 items-center justify-center rounded-full text-synergy-dark-grey hover:bg-synergy-light-grey/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40"
                  >
                    <Trash2 aria-hidden="true" className="h-5 w-5" />
                  </button>
                </div>
              )}
            </div>
            {open && (
              <AreaEditor
                area={area}
                others={areas
                  .filter(({ id, polygon }) => id !== area.id && polygon.length)
                  .map(({ polygon }) => polygon)}
                postalCode={plan.postalCode}
                onPostalCode={(postalCode) => onChange({ postalCode })}
                onChange={(changes) => change(area.id, changes)}
              />
            )}
          </section>
        );
      })}
      {areas.length < PV_LIMITS.areas && (
        <button type="button" className={secondaryButton} onClick={add}>
          <Plus
            aria-hidden="true"
            className="h-5 w-5 text-synergy-light-blue"
          />
          {t("roof.add")}
        </button>
      )}
    </div>
  );
};
