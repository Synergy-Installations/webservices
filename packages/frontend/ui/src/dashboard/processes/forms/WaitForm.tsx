import {
  type Block,
  needsLate,
  PROCESS_LIMITS,
  type WaitUntil,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { CheckField, SelectField, TextField } from "../../offers/fields";
import { useT } from "../../shared/language/useT";
import { DaysField, type FormProps, useEventOptions } from "./fields";

type WaitBlock = Extract<Block, { kind: "wait" }>;

const KINDS: Record<WaitUntil["kind"], string> = {
  duration: "einige Zeit",
  event: "bis etwas passiert",
  requests: "bis alles Angeforderte da ist",
  date: "bis zu einem Tag",
};
const EMPTY: {
  [K in WaitUntil["kind"]]: Extract<WaitUntil, { kind: K }>;
} = {
  duration: { kind: "duration", amount: 3, unit: "days" },
  event: { kind: "event", events: [] },
  requests: { kind: "requests" },
  date: { kind: "date", of: "booking", fieldId: "", day: "", offset: 0 },
};
const MAX_EVENTS = 5;

/** „Warten“: on what, and what happens if it does not come. */
export const WaitForm = ({
  block,
  choices,
  hasProject,
  onChange,
}: FormProps<WaitBlock> & { hasProject: boolean }) => {
  const t = useT();
  const { isOn } = useFeatures();
  const events = useEventOptions();
  const { until, late } = block;
  const change = (next: WaitUntil) =>
    onChange({
      ...block,
      until: next,
      late: needsLate(next) ? (late ?? { days: 14, blocks: [] }) : null,
    });
  const dates = choices.fields.filter(({ type }) => type === "date");
  return (
    <div className="space-y-4">
      <SelectField
        label={t("Worauf wird gewartet?")}
        value={until.kind}
        options={Object.fromEntries(
          (Object.keys(KINDS) as WaitUntil["kind"][])
            .filter(
              (kind) =>
                kind === until.kind ||
                ((hasProject || kind === "duration" || kind === "date") &&
                  (kind !== "requests" || isOn("customerRequests")))
            )
            .map((kind) => [kind, t(KINDS[kind])])
        )}
        onChange={(kind) =>
          change(
            kind === "date" && !hasProject
              ? { ...EMPTY.date, of: "day" }
              : EMPTY[kind as WaitUntil["kind"]]
          )
        }
      />
      {until.kind === "duration" && (
        <div className="flex flex-wrap items-end gap-3">
          <DaysField
            // Another unit has another largest number.
            key={until.unit}
            label={t("Wie lange?")}
            unit=""
            value={until.amount}
            min={1}
            max={
              until.unit === "hours"
                ? PROCESS_LIMITS.hours
                : PROCESS_LIMITS.days
            }
            onChange={(amount) => change({ ...until, amount })}
          />
          <SelectField
            label={t("Einheit")}
            hideLabel
            value={until.unit}
            options={{ days: t("Tage"), hours: t("Stunden") }}
            onChange={(unit) =>
              change({
                ...until,
                unit: unit === "hours" ? "hours" : "days",
                amount: Math.min(until.amount, PROCESS_LIMITS.hours),
              })
            }
          />
        </div>
      )}
      {until.kind === "event" && (
        <div role="group" aria-label={t("Eines davon genügt")}>
          <p className="text-sm font-medium text-gray-900">
            {t("Eines davon genügt")}
          </p>
          {events.map(([event, label]) => (
            <CheckField
              key={event}
              label={label}
              checked={until.events.includes(event)}
              disabled={
                until.events.length >= MAX_EVENTS &&
                !until.events.includes(event)
              }
              onChange={(isChosen) =>
                change({
                  ...until,
                  events: isChosen
                    ? [...until.events, event]
                    : until.events.filter((other) => other !== event),
                })
              }
            />
          ))}
        </div>
      )}
      {until.kind === "date" && (
        <>
          <SelectField
            label={t("Welcher Tag?")}
            value={until.of}
            options={Object.fromEntries(
              [
                ["booking", t("Tag der Montage"), hasProject] as const,
                [
                  "field",
                  t("Datum in einem eigenen Feld"),
                  hasProject && dates.length > 0,
                ] as const,
                ["day", t("Ein bestimmter Tag"), true] as const,
              ]
                .filter(([of, , isThere]) => isThere || of === until.of)
                .map(([of, label]) => [of, label])
            )}
            onChange={(of) =>
              change({ ...EMPTY.date, of } as Extract<
                WaitUntil,
                { kind: "date" }
              >)
            }
          />
          {until.of === "field" && (
            <SelectField
              label={t("Feld")}
              value={until.fieldId}
              empty={t("Feld wählen")}
              options={Object.fromEntries(
                dates.map(({ id, label }) => [id, label])
              )}
              onChange={(fieldId) => change({ ...until, fieldId })}
            />
          )}
          {until.of === "day" ? (
            <TextField
              label={t("Tag")}
              type="date"
              className="max-w-xs"
              value={until.day}
              onChange={(day) => change({ ...until, day })}
            />
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <DaysField
                key={until.offset < 0 ? "before" : "after"}
                label={t("Abstand")}
                unit={t("Tage")}
                value={Math.abs(until.offset)}
                max={until.offset < 0 ? 60 : PROCESS_LIMITS.days}
                onChange={(days) =>
                  change({
                    ...until,
                    offset: until.offset < 0 ? -days : days,
                  })
                }
              />
              <SelectField
                label={t("Davor oder danach")}
                hideLabel
                value={until.offset < 0 ? "before" : "after"}
                options={{ after: t("danach"), before: t("davor") }}
                onChange={(side) =>
                  change({
                    ...until,
                    offset:
                      side === "before"
                        ? -Math.min(Math.abs(until.offset) || 1, 60)
                        : Math.abs(until.offset),
                  })
                }
              />
            </div>
          )}
          <p className="text-sm text-gray-600">
            {t("Liegt der Tag schon zurück, geht es gleich weiter.")}
          </p>
        </>
      )}
      {late && (
        <div>
          <DaysField
            label={t("Spätestens nach")}
            unit={t("Tagen geht es ohne weiter.")}
            value={late.days}
            min={1}
            max={PROCESS_LIMITS.days}
            onChange={(days) => onChange({ ...block, late: { ...late, days } })}
          />
          <p className="text-sm text-gray-600">
            {t(
              "Was in diesem Fall vorher passieren soll, zum Beispiel eine Aufgabe „Anrufen“, fügen Sie in der Ansicht unter dem Baustein ein."
            )}
          </p>
        </div>
      )}
    </div>
  );
};
