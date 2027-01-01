import type { PROCESS_LIMITS } from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import { EVENT_LABELS } from "@com.synergy/frontend-backend-dashboard/platform/eventNames";
import { RULE_EVENTS } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import type { EventName } from "@com.synergy/frontend-backend-dashboard/platform/eventNames";
import { useState } from "react";
import { inputClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";
import type { ProcessChoices } from "../useProcessChoices";

export type Limits = typeof PROCESS_LIMITS;

/** What every form of a block gets. */
export interface FormProps<B> {
  block: B;
  choices: ProcessChoices;
  onChange: (block: B) => void;
}

/** What goes out without a person in between, and how often. */
export const ASK_TEXT =
  "Das geht ohne Rückfrage an Kunden, jedes Mal, wenn der Ablauf hier ankommt. Bitte vorher mit „Probelauf“ ansehen.";

/** „Bis wann: [7] Tage“ A whole number; the field keeps what is typed. */
export const DaysField = ({
  label,
  unit,
  value,
  min = 0,
  max,
  onChange,
}: {
  label: string;
  /** Already translated, behind the number. */
  unit: string;
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
}) => {
  const [typed, setTyped] = useState(String(value));
  return (
    <label className="flex min-h-[44px] flex-wrap items-center gap-2 text-sm text-gray-900">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          const number = Math.round(Number(event.target.value));
          if (event.target.value && Number.isFinite(number)) {
            onChange(Math.min(Math.max(number, min), max));
          }
        }}
        // What counts stands there again.
        onBlur={() => setTyped(String(value))}
        className={`${inputClasses} !w-24`}
      />
      {unit}
    </label>
  );
};

export const useEventOptions = (): (readonly [EventName, string])[] => {
  const t = useT();
  return RULE_EVENTS.map((event) => [event, t(EVENT_LABELS[event])] as const);
};

/** A part of a form with its name above it. */
export const Part = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <div role="group" aria-label={title}>
    <p className="mb-2 text-sm font-semibold text-gray-900">{title}</p>
    {children}
  </div>
);
