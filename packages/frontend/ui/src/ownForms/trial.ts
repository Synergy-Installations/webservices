/** For trying out a questionnaire: days that look like free ones. Pure. */
import type { CalendarSlot } from "../shared/montage/MontageSlotCalendar";

const DAY = 24 * 60 * 60 * 1000;

/** Every second working day from in two weeks on, each two days long. */
export function trialDates(today: string): CalendarSlot[] {
  const start = Date.parse(`${today}T12:00:00Z`) + 14 * DAY;
  const working = Array.from(
    { length: 40 },
    (_, index) => new Date(start + index * DAY)
  )
    .filter((day) => day.getUTCDay() !== 0 && day.getUTCDay() !== 6)
    .map((day) => day.toISOString().slice(0, 10));
  return working
    .slice(0, -1)
    .map((startDate, index) => ({
      startDate,
      endDate: working[index + 1],
      workingDays: [startDate, working[index + 1]],
    }))
    .filter((_, index) => index % 2 === 0);
}
