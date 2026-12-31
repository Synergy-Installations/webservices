"use client";

import { useEffect, useRef, useState } from "react";
import type { MontageAnswer } from "@com.synergy/frontend-backend-dashboard/forms/answers";
import type {
  FormLanguage,
  FormWords,
} from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  type CalendarSlot,
  MontageSlotCalendar,
} from "../shared/montage/MontageSlotCalendar";

/** The free days, looked up anew every time the question comes up. */
export const MontageField = ({
  value,
  onChange,
  load,
  words,
  language,
}: {
  value: MontageAnswer | null;
  onChange: (value: MontageAnswer | null) => void;
  load: () => Promise<CalendarSlot[]>;
  words: FormWords;
  language: FormLanguage;
}) => {
  const [slots, setSlots] = useState<CalendarSlot[] | null>(null);
  const latest = useRef({ value, onChange, load });
  latest.current = { value, onChange, load };

  useEffect(() => {
    let isGone = false;
    latest.current.load().then(
      (found) => {
        if (isGone) return;
        setSlots(found);
        const { value: chosen, onChange: set } = latest.current;
        // The answers before it changed, or somebody else took the day.
        if (chosen && !found.some((slot) => slot.startDate === chosen.day)) {
          set(null);
        }
      },
      () => {
        if (!isGone) setSlots([]);
      }
    );
    return () => {
      isGone = true;
    };
  }, []);

  if (!slots) return <p role="status">{words("montageLoading")}</p>;
  if (!slots.length) return <p role="status">{words("montageNone")}</p>;
  return (
    <>
      <MontageSlotCalendar
        slots={slots}
        chosen={value?.day}
        language={language}
        onPick={(slot) =>
          onChange(
            // Clicked again: without a day after all.
            slot.startDate === value?.day
              ? null
              : { day: slot.startDate, endDay: slot.endDate, teamId: "" }
          )
        }
      />
      <p role="status" className="mt-2 text-center font-medium">
        {value && words("montageChosen", { day: formatDay(value.day) })}
      </p>
    </>
  );
};

export default MontageField;
