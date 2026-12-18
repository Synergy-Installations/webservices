"use client";

import { clsx } from "clsx";
import { useId } from "react";
import { normalizeAzimuth } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  COMPASS_POINTS,
  compassPoint,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { SliderField, usePvFormats, usePvTexts } from "./fields";

const STEP = 5;
const round = (value: number): number => Math.round(value * 10) / 10;

/**
 * The direction an area faces, as on a map with north at the top: eight
 * directions to tap and a slider for everything in between.
 */
export const Compass = ({
  azimuth,
  onChange,
}: {
  azimuth: number;
  onChange: (azimuth: number) => void;
}) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const name = useId();
  const current = compassPoint(azimuth);

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative h-48 w-48 shrink-0 rounded-full border-2 border-synergy-light-grey bg-gray-50">
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="absolute inset-0"
        >
          <g
            transform={`rotate(${azimuth} 50 50)`}
            stroke="#23B9D6"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          >
            <path d="M36 42 H64" stroke="#3C3C3B" />
            <path d="M50 45 V66 M43 59 L50 66 L57 59" />
          </g>
        </svg>
        {COMPASS_POINTS.map((point, index) => {
          const angle = (index * Math.PI) / 4;
          const chosen = point === current;
          return (
            <label
              key={point}
              className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer"
              style={{
                left: `${round(50 - Math.sin(angle) * 39)}%`,
                top: `${round(50 + Math.cos(angle) * 39)}%`,
              }}
            >
              <input
                type="radio"
                name={name}
                checked={chosen}
                aria-label={t(`directions.${point}`)}
                onChange={() => onChange(normalizeAzimuth(index * 45))}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={clsx(
                  "flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-synergy-light-blue/40",
                  chosen
                    ? "bg-synergy-light-blue text-white"
                    : "text-synergy-dark-grey hover:bg-synergy-light-blue/15"
                )}
              >
                {t(`directionsShort.${point}`)}
              </span>
            </label>
          );
        })}
      </div>
      <div className="w-full min-w-0 grow">
        <p className="mb-3 text-xl font-black text-synergy-dark-grey">
          {t(`directions.${current}`)}
        </p>
        {/* From east over south to west, so that the middle is the best. */}
        <SliderField
          label={t("roof.degrees")}
          value={azimuth}
          display={t("units.degrees", {
            // Written as on a compass: 0 = north, 180 = south.
            value: formats.number((azimuth + 540) % 360),
          })}
          min={-180}
          max={180}
          step={STEP}
          onChange={onChange}
        />
      </div>
    </div>
  );
};
