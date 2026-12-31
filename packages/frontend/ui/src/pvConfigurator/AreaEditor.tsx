"use client";

import { clsx } from "clsx";
import { ChevronDown, FlipVertical2, MapPinned } from "lucide-react";
import { useState } from "react";
import {
  DEFAULT_TILT,
  type LatLng,
  normalizeAzimuth,
  PV_COVERINGS,
  PV_LIMITS,
  PV_MOUNTS,
  type PvArea,
  type PvMount,
  type PvOwnPart,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { areaKwp } from "@com.synergy/frontend-backend-dashboard/pvEnergy";
import {
  estimateAzimuth,
  polygonAreaM2,
} from "@com.synergy/frontend-backend-dashboard/pvRoofGeometry";
import { Compass } from "./Compass";
import {
  ChoiceCards,
  ChoicePills,
  NumberField,
  Question,
  secondaryButton,
  SliderField,
  textButton,
  usePvFormats,
  usePvTexts,
} from "./fields";
import { MountPicture, TiltPicture } from "./pictures";
import { RoofMap } from "./RoofMap";
import { hasMap, usePvSetup } from "./setup";

type Way = "draw" | "area" | "modules";

/** Walls and railings cannot be seen from above. */
const isOnPhoto = (mount: PvMount): boolean =>
  mount !== "facade" && mount !== "balcony";

const firstWay = (area: PvArea): Way => {
  if (area.mode === "modules") return "modules";
  return area.areaM2 > 0 && area.polygon.length === 0 ? "area" : "draw";
};

export const AreaEditor = ({
  area,
  own,
  others,
  postalCode,
  onPostalCode,
  onChange,
}: {
  area: PvArea;
  /** In the configurator of a company. */
  own?: PvOwnPart;
  others: LatLng[][];
  postalCode: string;
  onPostalCode: (postalCode: string) => void;
  onChange: (changes: Partial<PvArea>) => void;
}) => {
  const t = usePvTexts();
  const { isNarrow } = usePvSetup();
  const formats = usePvFormats();
  const [chosenWay, setChosenWay] = useState<Way>(() => firstWay(area));
  const [mapOpen, setMapOpen] = useState(area.polygon.length > 0);

  /** Somebody outside of Austria: there is no aerial photo to draw on. */
  const [isOutside, setIsOutside] = useState(false);

  const canDraw = hasMap({ own }) && isOnPhoto(area.mount);
  const ways: Way[] = canDraw
    ? ["draw", "area", "modules"]
    : ["area", "modules"];
  const way = ways.includes(chosenWay) ? chosenWay : "area";
  const kwp = areaKwp(area);

  const draw = (polygon: LatLng[]): void => {
    // Only a new drawing suggests a direction; moving a corner keeps it.
    const azimuth = area.polygon.length === 0 ? estimateAzimuth(polygon) : null;
    onChange({
      mode: "area",
      polygon,
      areaM2: Math.round(polygonAreaM2(polygon)),
      ...(azimuth === null ? {} : { azimuth }),
    });
  };

  return (
    <div className="px-3 pb-6 sm:px-6">
      <Question title={t("roof.mount")}>
        <ChoiceCards
          small
          className={clsx(
            "grid-cols-[repeat(2,minmax(0,1fr))] sm:grid-cols-[repeat(3,minmax(0,1fr))]",
            !isNarrow && "md:grid-cols-[repeat(5,minmax(0,1fr))]"
          )}
          choices={PV_MOUNTS.map((mount) => ({
            value: mount,
            title: t(`mounts.${mount}`),
            picture: <MountPicture mount={mount} />,
          }))}
          value={area.mount}
          onChange={(mount) =>
            onChange({
              mount,
              covering: mount === "pitched" ? "tiles" : null,
              tilt: DEFAULT_TILT[mount],
              ...(isOnPhoto(mount) ? {} : { polygon: [] }),
            })
          }
        />
      </Question>

      {area.mount === "pitched" && (
        <Question title={t("roof.covering")}>
          <ChoicePills
            label={t("roof.covering")}
            choices={PV_COVERINGS.map((covering) => ({
              value: covering,
              title: t(`coverings.${covering}`),
            }))}
            value={area.covering}
            onChange={(covering) => onChange({ covering })}
          />
        </Question>
      )}

      <Question title={t("roof.size")}>
        <ChoicePills
          label={t("roof.size")}
          choices={ways.map((value) => ({
            value,
            title: t(`roof.ways.${value}`),
          }))}
          value={way}
          onChange={(value) => {
            setIsOutside(false);
            setChosenWay(value);
            onChange({ mode: value === "modules" ? "modules" : "area" });
          }}
        />
        {isOnPhoto(area.mount) && (isOutside || !hasMap({ own })) && (
          <p
            role={isOutside ? "status" : undefined}
            className="mt-3 text-sm text-synergy-dark-grey"
          >
            {t("roof.noMap")}
          </p>
        )}
        <div className="mt-4">
          {way === "draw" &&
            (mapOpen ? (
              <RoofMap
                polygon={area.polygon}
                others={others}
                azimuth={area.azimuth}
                postalCode={postalCode}
                onPostalCode={onPostalCode}
                onDraw={draw}
                onOutside={
                  own &&
                  (() => {
                    setIsOutside(true);
                    setChosenWay("area");
                    onChange({ mode: "area" });
                  })
                }
              />
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-synergy-light-grey p-5 text-center">
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => setMapOpen(true)}
                >
                  <MapPinned
                    aria-hidden="true"
                    className="h-5 w-5 text-synergy-light-blue"
                  />
                  {t("map.open")}
                </button>
                <p className="mx-auto mt-3 max-w-md text-sm text-synergy-dark-grey/75">
                  {t("map.notice")}
                </p>
              </div>
            ))}
          {way === "area" && (
            <div className="max-w-xs">
              <NumberField
                label={t("roof.areaM2")}
                hint={t("roof.areaHint")}
                unit="m²"
                value={area.areaM2 || null}
                max={PV_LIMITS.areaM2}
                onChange={(value) => onChange({ areaM2: value ?? 0 })}
              />
            </div>
          )}
          {way === "modules" && (
            <div className="grid max-w-md gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
              <NumberField
                label={t("roof.moduleCount")}
                value={area.moduleCount || null}
                max={PV_LIMITS.moduleCount}
                onChange={(value) => onChange({ moduleCount: value ?? 0 })}
              />
              {own?.module ? (
                <p className="self-end pb-3 text-sm text-synergy-dark-grey">
                  {t("roof.withModule", {
                    name: own.module.name,
                    value: formats.number(area.moduleWp),
                  })}
                </p>
              ) : (
                <NumberField
                  label={t("roof.moduleWp")}
                  unit="Wp"
                  value={area.moduleWp || null}
                  max={PV_LIMITS.moduleWp.max}
                  onChange={(value) => onChange({ moduleWp: value ?? 0 })}
                />
              )}
            </div>
          )}
        </div>
        {kwp > 0 && (
          <p className="mt-3 text-sm font-semibold text-synergy-dark-grey">
            {t("roof.fits", {
              kwp: t("units.kwp", { value: formats.number(kwp, 1) }),
            })}
          </p>
        )}
      </Question>

      <Question title={t("roof.direction")}>
        <Compass
          azimuth={area.azimuth}
          onChange={(azimuth) => onChange({ azimuth })}
        />
        {area.mount === "pitched" && area.polygon.length > 0 && (
          <button
            type="button"
            className={clsx(textButton, "mt-4")}
            onClick={() =>
              onChange({ azimuth: normalizeAzimuth(area.azimuth + 180) })
            }
          >
            <FlipVertical2 aria-hidden="true" className="h-4 w-4" />
            {t("roof.turnAround")}
          </button>
        )}
      </Question>

      <Question title={t("roof.tilt")}>
        <div className="flex max-w-md items-center gap-5">
          <TiltPicture tilt={area.tilt} />
          <div className="min-w-0 grow">
            <SliderField
              label={t("roof.tiltLabel")}
              value={area.tilt}
              display={t("units.degrees", {
                value: formats.number(area.tilt),
              })}
              min={0}
              max={90}
              step={1}
              onChange={(tilt) => onChange({ tilt })}
            />
          </div>
        </div>
      </Question>

      <details className="group mt-8" open={area.offMonths.length > 0}>
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded text-sm font-bold text-synergy-dark-grey focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40 [&::-webkit-details-marker]:hidden">
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 text-synergy-light-blue transition-transform group-open:rotate-180"
          />
          {t("roof.offMonths")}
        </summary>
        <p className="mt-2 text-sm text-synergy-dark-grey/75">
          {t("roof.offMonthsHint")}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {Array.from({ length: 12 }, (_, month) => {
            const off = area.offMonths.includes(month);
            return (
              <label key={month} className="relative cursor-pointer">
                <input
                  type="checkbox"
                  checked={off}
                  aria-label={formats.month(month)}
                  onChange={() =>
                    onChange({
                      offMonths: off
                        ? area.offMonths.filter((value) => value !== month)
                        : [...area.offMonths, month].sort((a, b) => a - b),
                    })
                  }
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={clsx(
                    "block min-w-[3.5rem] rounded-full border-2 px-3 py-1.5 text-center text-sm font-bold peer-focus-visible:ring-4 peer-focus-visible:ring-synergy-light-blue/40",
                    off
                      ? "border-synergy-dark-grey bg-synergy-dark-grey text-white"
                      : "border-synergy-light-grey text-synergy-dark-grey hover:border-synergy-light-blue/60"
                  )}
                >
                  {formats.month(month, "short")}
                </span>
              </label>
            );
          })}
        </div>
      </details>
    </div>
  );
};
