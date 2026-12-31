"use client";

import { clsx } from "clsx";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo, useState, type ReactNode } from "react";
import {
  PV_OWN_TEXT_KEYS,
  PV_OWN_TEXTS,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import {
  parseNumber,
  pvFormats,
  type PvFormats,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { usePvSetup } from "./setup";

/** Small building blocks of the PV-Konfigurator, in the look of the website. */

/** Where Tailwind does not reach; a company can replace it, see its config. */
const BRAND = "rgb(var(--brand-accent, 35 185 214))";

/** Our sentences, or what a company wrote in their place. */
export const usePvTexts = () => {
  const ours = useTranslations("LandingPage.PvConfigurator");
  const { options } = usePvSetup();
  return useMemo(() => {
    const own = new Map<string, string>(
      options
        ? PV_OWN_TEXT_KEYS.filter((key) => options.texts[key]).map((key) => [
            PV_OWN_TEXTS[key].replaces,
            options.texts[key],
          ])
        : []
    );
    if (!own.size) return ours;
    const texts = (key: string, values?: Parameters<typeof ours>[1]) =>
      own.get(key) ?? ours(key as Parameters<typeof ours>[0], values);
    return Object.assign(texts, {
      raw: ours.raw,
      rich: ours.rich,
      markup: ours.markup,
      has: ours.has,
    }) as typeof ours;
  }, [ours, options]);
};

export function usePvFormats(): PvFormats {
  const locale = useLocale();
  return useMemo(() => pvFormats(locale), [locale]);
}

export const inputClass =
  "w-full rounded-xl border-2 border-synergy-light-grey bg-white px-4 py-3 text-base font-medium text-synergy-dark-grey shadow-sm transition-colors placeholder:font-normal placeholder:text-synergy-mid-grey hover:border-synergy-light-blue/50 focus:border-synergy-light-blue focus:outline-none focus:ring-4 focus:ring-synergy-light-blue/20";

/** In words what „.btn“ is on the website: own questionnaires load without it. */
const button =
  "inline-flex items-center justify-center whitespace-nowrap px-4 py-[11px] transition-all";

export const primaryButton = `${button} shadow-lg gap-2 !rounded-[10px] bg-synergy-light-blue !text-base !font-bold text-white hover:bg-synergy-light-blue/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40 disabled:cursor-not-allowed disabled:opacity-60`;

export const secondaryButton = `${button} gap-2 !rounded-[10px] border-2 border-synergy-light-grey bg-white !text-base !font-bold text-synergy-dark-grey hover:border-synergy-light-blue focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40 disabled:cursor-not-allowed disabled:opacity-60`;

export const textButton =
  "inline-flex items-center gap-1.5 rounded text-sm font-bold text-synergy-dark-grey underline decoration-synergy-light-blue decoration-2 underline-offset-4 hover:decoration-synergy-dark-grey focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40";

export const checkboxClass =
  "shrink-0 rounded border-2 border-synergy-mid-grey bg-white text-synergy-light-blue focus:ring-4 focus:ring-synergy-light-blue/40";

/** One question of a step with its answers. */
export const Question = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) => (
  <fieldset className="mt-8 min-w-0">
    <legend className="text-lg font-bold text-synergy-dark-grey">
      {title}
    </legend>
    {hint && <p className="mt-1 text-sm text-synergy-dark-grey/75">{hint}</p>}
    <div className="mt-3">{children}</div>
  </fieldset>
);

export interface Choice<T extends string> {
  value: T;
  title: string;
  text?: string;
  picture?: ReactNode;
}

/** Cards of which one can be chosen. */
export function ChoiceCards<T extends string>({
  choices,
  value,
  onChange,
  className = "grid-cols-[repeat(2,minmax(0,1fr))] sm:grid-cols-[repeat(3,minmax(0,1fr))]",
  small = false,
}: {
  choices: Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
  /** For many cards in a row. */
  small?: boolean;
}) {
  const name = useId();
  return (
    <div className={clsx("grid gap-3", className)}>
      {choices.map((choice) => {
        const chosen = choice.value === value;
        return (
          <label key={choice.value} className="relative block cursor-pointer">
            <input
              type="radio"
              name={name}
              value={choice.value}
              checked={chosen}
              onChange={() => onChange(choice.value)}
              className="peer sr-only"
            />
            <span
              className={clsx(
                "flex h-full flex-col rounded-2xl border-2 p-3 transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-synergy-light-blue/40",
                small ? "text-sm" : "sm:p-4",
                chosen
                  ? "border-synergy-light-blue bg-synergy-light-blue/10"
                  : "border-synergy-light-grey bg-white hover:border-synergy-light-blue/60"
              )}
            >
              {choice.picture && (
                <span className="mb-2 block text-synergy-light-blue">
                  {choice.picture}
                </span>
              )}
              <span className="block break-words font-bold leading-tight text-synergy-dark-grey">
                {choice.title}
              </span>
              {choice.text && (
                <span className="mt-1 block text-sm leading-snug text-synergy-dark-grey/75">
                  {choice.text}
                </span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Short answers side by side, one can be chosen. */
export function ChoicePills<T extends string>({
  choices,
  value,
  onChange,
  label,
  tone = "light",
}: {
  choices: { value: T; title: string }[];
  value: T | null;
  onChange: (value: T) => void;
  label?: string;
  tone?: "light" | "dark";
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {choices.map((choice) => {
        const chosen = choice.value === value;
        return (
          <label key={choice.value} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              value={choice.value}
              checked={chosen}
              onChange={() => onChange(choice.value)}
              className="peer sr-only"
            />
            <span
              className={clsx(
                "block rounded-full border-2 px-4 py-2 text-sm font-bold transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-synergy-light-blue/40",
                chosen
                  ? "border-synergy-light-blue bg-synergy-light-blue text-white"
                  : tone === "dark"
                    ? "border-white/30 text-white hover:border-synergy-light-blue"
                    : "border-synergy-light-grey bg-white text-synergy-dark-grey hover:border-synergy-light-blue/60"
              )}
            >
              {choice.title}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** A number with its unit, typed in whatever way people write numbers. */
export function NumberField({
  label,
  labelHidden = false,
  hint,
  unit,
  wideUnit = false,
  value,
  onChange,
  max,
  digits = 0,
  placeholder,
  plain = false,
  tone = "light",
}: {
  label: string;
  /** For a label that already stands above, as the title of the question. */
  labelHidden?: boolean;
  hint?: string;
  unit?: string;
  /** More room for a long unit. */
  wideUnit?: boolean;
  /** Null shows an empty field. */
  value: number | null;
  /** Null when the field has been emptied. */
  onChange: (value: number | null) => void;
  max: number;
  digits?: number;
  placeholder?: string;
  /** Without a separator, e.g. for a year. */
  plain?: boolean;
  tone?: "light" | "dark";
}) {
  const id = useId();
  const formats = usePvFormats();
  /** What is being typed; null while the field is not in use. */
  const [draft, setDraft] = useState<string | null>(null);
  const written = (number: number): string =>
    plain ? String(number) : formats.number(number, digits);
  const shown = draft ?? (value === null ? "" : written(value));

  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className={clsx(
          labelHidden ? "sr-only" : "mb-1.5 block text-sm font-semibold",
          tone === "dark" ? "text-white" : "text-synergy-dark-grey"
        )}
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode={digits > 0 ? "decimal" : "numeric"}
          autoComplete="off"
          value={shown}
          placeholder={placeholder}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onFocus={(event) => {
            setDraft(shown);
            event.target.select();
          }}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            if (!text.trim()) {
              onChange(null);
              return;
            }
            const typed = parseNumber(text);
            if (typed !== null) {
              onChange(Number(Math.min(max, typed).toFixed(digits)));
            }
          }}
          onBlur={() => setDraft(null)}
          className={clsx(inputClass, unit && (wideUnit ? "!pr-40" : "!pr-16"))}
        />
        {unit && (
          <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-medium text-synergy-dark-grey/75">
            {unit}
          </span>
        )}
      </div>
      {hint && (
        <p
          id={`${id}-hint`}
          className={clsx(
            "mt-1.5 text-sm",
            tone === "dark" ? "text-white/75" : "text-synergy-dark-grey/75"
          )}
        >
          {hint}
        </p>
      )}
    </div>
  );
}

/** A slider with its current value next to the label. */
export function SliderField({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
  tone = "light",
}: {
  label: string;
  value: number;
  /** The value as text, also for screen readers. */
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  tone?: "light" | "dark";
}) {
  const id = useId();
  const share = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const rest = tone === "dark" ? "rgba(255,255,255,0.25)" : "#E3E3E3";
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={id}
          className={clsx(
            "text-sm font-semibold",
            tone === "dark" ? "text-white/80" : "text-synergy-dark-grey"
          )}
        >
          {label}
        </label>
        <output
          htmlFor={id}
          className={clsx(
            "whitespace-nowrap text-lg font-black",
            tone === "dark" ? "text-white" : "text-synergy-dark-grey"
          )}
        >
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={display}
        onChange={(event) => onChange(Number(event.target.value))}
        className="pv-slider mt-1 h-8 w-full cursor-pointer appearance-none bg-transparent focus:outline-none"
        style={
          {
            "--pv-track": `linear-gradient(to right, ${BRAND} ${share}%, ${rest} ${share}%)`,
          } as React.CSSProperties
        }
      />
    </div>
  );
}

/** The look of all sliders; rendered once by the PV-Konfigurator. */
export const SliderStyles = () => (
  <style>{`
    input.pv-slider::-webkit-slider-runnable-track { height: 6px; border-radius: 9999px; background: var(--pv-track); }
    input.pv-slider::-moz-range-track { height: 6px; border-radius: 9999px; background: var(--pv-track); }
    input.pv-slider::-webkit-slider-thumb { -webkit-appearance: none; height: 24px; width: 24px; margin-top: -9px; border-radius: 9999px; border: 3px solid #fff; background: ${BRAND}; box-shadow: 0 1px 4px rgba(60,60,59,.45); }
    input.pv-slider::-moz-range-thumb { height: 18px; width: 18px; border-radius: 9999px; border: 3px solid #fff; background: ${BRAND}; box-shadow: 0 1px 4px rgba(60,60,59,.45); }
    input.pv-slider:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 5px rgb(var(--brand-accent, 35 185 214) / .45); }
    input.pv-slider:focus-visible::-moz-range-thumb { box-shadow: 0 0 0 5px rgb(var(--brand-accent, 35 185 214) / .45); }
  `}</style>
);

/** A message that asks for something; read out by screen readers. */
export const Notice = ({ children }: { children: ReactNode }) => (
  <p
    role="alert"
    className="rounded-xl border-l-4 border-synergy-light-blue bg-synergy-light-blue/10 px-4 py-3 text-sm font-semibold text-synergy-dark-grey"
  >
    {children}
  </p>
);
