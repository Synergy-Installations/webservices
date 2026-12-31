import {
  DAY_STATES,
  type DayState,
  weekdayOf,
  WEEKDAYS,
} from "@com.synergy/frontend-backend-dashboard/portal/availability";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useT } from "../../shared/language/useT";

const LOOK: Record<DayState, string> = {
  free: "border-green-300 bg-green-50 text-green-900",
  partly: "border-amber-300 bg-amber-50 text-amber-900",
  full: "border-gray-300 bg-gray-100 text-gray-700",
};

/** Four weeks as a small calendar, Monday first: frei, teilweise or voll. */
export const DayStrip = ({
  days,
}: {
  days: readonly { day: string; state: DayState }[];
}) => {
  const t = useT();
  if (!days.length) return null;
  return (
    <ol className="grid grid-cols-7 gap-1 text-center text-xs">
      {WEEKDAYS.map((name) => (
        <li key={name} aria-hidden className="text-gray-600">
          {t(name)}
        </li>
      ))}
      {days.map(({ day, state }, index) => (
        <li
          key={day}
          style={index ? undefined : { gridColumnStart: weekdayOf(day) + 1 }}
          className={`min-w-0 rounded border px-0.5 py-1 ${LOOK[state]}`}
        >
          <span aria-hidden className="block font-medium">
            {Number(day.slice(8))}.
          </span>
          <span className="sr-only">{formatDay(day)}: </span>
          {/* „teilweise“ does not fit on a phone. */}
          <span className="sr-only sm:not-sr-only">{t(DAY_STATES[state])}</span>
        </li>
      ))}
    </ol>
  );
};
