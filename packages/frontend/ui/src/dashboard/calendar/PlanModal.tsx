"use client";

import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import {
  AvailableSlot,
  useGetAvailabilityQuery,
  useRescheduleBookingMutation,
  useScheduleBookingMutation,
} from "@com.synergy/frontend-backend-dashboard/bookingApi";
import {
  defaultReservationEnd,
  latestReservationEnd,
} from "@com.synergy/frontend-backend-dashboard/calendar/reservationDays";
import { extractSubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  isDayKey,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useGetSubmitsQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useGetTeamsQuery } from "@com.synergy/frontend-backend-dashboard/teamApi";
import { formatDateKey } from "../../shared/montage/MontageSlotCalendar";
import {
  CapabilityChips,
  useCapabilityLabel,
} from "../../shared/montage/TeamAssignmentList";
import {
  buttonClasses,
  inputClasses,
  linkClasses,
} from "../shared/page/classes";
import { bookingProblem, powerLabel, workingDaysLabel } from "./bookingTexts";
import { DurationChoice, DurationEditor } from "./DurationEditor";
import { EquipmentPicker, takenOf, useEquipmentFor } from "./EquipmentPicker";
import { InformCustomer, MAILS_FAILED } from "./InformCustomer";
import { ServicesOfPlan } from "./ServicesOfPlan";
import { SidePanel } from "./SidePanel";
import { useT } from "../shared/language/useT";

const FIRST_SLOTS = 6;
const labelClasses = "mb-1 block text-sm font-medium text-gray-700";

type TeamMode = "auto" | "1" | "2";

/** What was ticked in the question; kept when another day is chosen. */
interface Draft {
  isReserving?: boolean;
  equipmentIds?: string[];
  informCustomer?: boolean;
}

/** After these the shown days are out of date. */
const STALE_DAYS = ["SLOT_TAKEN", "ALREADY_BOOKED", "OUTSIDE_WINDOW"];

/**
 * „Termin planen“: Anfrage, team and days, then the question what happens,
 * right below. `reserveOnly`: a Montageteam reserves days for itself.
 */
export const PlanModal = ({
  onClose,
  lockedSubmitId,
  isMove = false,
  currentTeamId = "",
  reserveOnly = false,
}: {
  onClose: () => void;
  lockedSubmitId?: string;
  /** Opened to move an appointment: the free days show at once. */
  isMove?: boolean;
  /** The team that has the appointment is asked first. */
  currentTeamId?: string;
  reserveOnly?: boolean;
}) => {
  const t = useT();
  const [submitId, setSubmitId] = useState(lockedSubmitId ?? "");
  return (
    <SidePanel
      title={t(
        reserveOnly
          ? "Termin reservieren"
          : isMove
            ? "Termin verschieben"
            : "Termin planen"
      )}
      onClose={onClose}
      wide
    >
      {!lockedSubmitId && (
        <SubmitSelect value={submitId} onChange={setSubmitId} />
      )}
      {submitId && (
        <PlanSteps
          key={submitId}
          submitId={submitId}
          isMove={isMove}
          currentTeamId={currentTeamId}
          reserveOnly={reserveOnly}
          onClose={onClose}
        />
      )}
    </SidePanel>
  );
};

/** Teams, duration and free days of one Anfrage. */
const PlanSteps = ({
  submitId,
  isMove,
  currentTeamId,
  reserveOnly,
  onClose,
}: {
  submitId: string;
  isMove: boolean;
  currentTeamId: string;
  reserveOnly: boolean;
  onClose: () => void;
}) => {
  const t = useT();
  // "auto" = match teams to the Submit's components (optional preferred
  // team); "1"/"2" = Montagefirma(s) picked by hand (2 = halbe Dauer).
  const [mode, setMode] = useState<TeamMode>("auto");
  const [teamA, setTeamA] = useState(currentTeamId);
  const [teamB, setTeamB] = useState("");
  const [duration, setDuration] = useState<DurationChoice>({});
  // One of several appointments: only these services; undefined = as booked.
  const [serviceKeys, setServiceKeys] = useState<string[]>();
  const [visibleCount, setVisibleCount] = useState(FIRST_SLOTS);
  const [isChanging, setIsChanging] = useState(isMove);
  const [chosen, setChosen] = useState<AvailableSlot | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [isBookedWithoutMail, setIsBookedWithoutMail] = useState(false);
  const capLabel = useCapabilityLabel();
  const { data: teamsRes } = useGetTeamsQuery();
  const allTeams = (teamsRes?.data ?? []) as any[];
  const matchable = allTeams.filter(
    (team) => team.active !== false && team.capabilities?.length
  );
  const preferred = matchable.some((team) => String(team._id) === teamA)
    ? teamA
    : "";

  const picked =
    mode === "auto"
      ? []
      : (mode === "2" ? [teamA, teamB] : [teamA]).filter(Boolean);
  const isTeamMissing = mode !== "auto" && picked.length < Number(mode);
  const teamChoice = {
    teamIds: mode === "auto" ? undefined : picked,
    preferredTeamId: (mode === "auto" && preferred) || null,
  };
  const query = useGetAvailabilityQuery(
    {
      submitId,
      ...teamChoice,
      workFactors: duration.factors,
      fixedDays: duration.fixedDays,
      serviceKeys,
    },
    { skip: isTeamMissing, refetchOnMountOrArgChange: true }
  );
  // While other days are looked up the old answer stays, but not its days.
  const answer = query.data?.data;
  const slots = query.isFetching ? [] : (answer?.slots ?? []);
  const existing = answer?.existingBooking ?? null;
  const showsSlots = !!answer && (!existing || isChanging);

  const changeTeams = (change: () => void) => {
    change();
    setChosen(null);
    setVisibleCount(FIRST_SLOTS);
  };

  if (isBookedWithoutMail) {
    return (
      <>
        <p role="status" className="text-sm text-gray-900">
          {t(MAILS_FAILED)}
        </p>
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("primary", "mt-3")}
        >
          {t("Verstanden")}
        </button>
      </>
    );
  }

  return (
    <>
      {!reserveOnly && (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="sm:flex-1">
            <span className={labelClasses}>{t("Teams")}</span>
            <select
              value={mode}
              onChange={(event) =>
                changeTeams(() => {
                  setMode(event.target.value as TeamMode);
                  setTeamA("");
                  setTeamB("");
                })
              }
              className={inputClasses}
            >
              <option value="auto">{t("Automatisch nach Fähigkeiten")}</option>
              <option value="1">{t("Ein Team auswählen")}</option>
              <option value="2">
                {t("Zwei Teams auswählen (halbe Dauer)")}
              </option>
            </select>
          </label>
          <TeamSelect
            label={t(
              mode === "auto" ? "Wunschteam" : mode === "2" ? "Team 1" : "Team"
            )}
            emptyLabel={t(mode === "auto" ? "Keines" : "Bitte wählen")}
            teams={mode === "auto" ? matchable : allTeams}
            value={mode === "auto" ? preferred : teamA}
            exclude={teamB}
            onChange={(id) => changeTeams(() => setTeamA(id))}
          />
          {mode === "2" && (
            <TeamSelect
              label={t("Team 2")}
              emptyLabel={t("Bitte wählen")}
              teams={allTeams}
              value={teamB}
              exclude={teamA}
              onChange={(id) => changeTeams(() => setTeamB(id))}
            />
          )}
        </div>
      )}

      {query.isError ? (
        <div role="alert" className="mb-3 text-sm text-red-700">
          {t(
            bookingProblem(
              query.error,
              "Die freien Tage konnten nicht geladen werden."
            )
          )}{" "}
          <button
            type="button"
            onClick={() => query.refetch()}
            className={linkClasses}
          >
            {t("Noch einmal versuchen")}
          </button>
        </div>
      ) : !answer ? (
        !isTeamMissing && (
          <p role="status" className="text-sm text-gray-600">
            {t("Freie Tage werden gesucht…")}
          </p>
        )
      ) : (
        <>
          {answer.services && (
            <ServicesOfPlan
              services={answer.services}
              onChoose={(keys, team) =>
                changeTeams(() => {
                  setServiceKeys(keys);
                  setDuration({});
                  setMode("auto");
                  setTeamA(team ?? "");
                  setTeamB("");
                })
              }
            />
          )}
          <div className="mb-3 text-sm text-gray-700">
            <p hidden={!answer.isPowerMissing && !answer.fields.kWp}>
              {answer.isPowerMissing ? (
                <strong className="font-medium text-amber-800">
                  {t("Leistung fehlt")}
                </strong>
              ) : (
                t(
                  `${powerLabel(answer.fields.kWp)}${answer.fields.powerFrom === "offer" ? " aus dem angenommenen Angebot" : ""}`
                )
              )}
              {answer.requirements.keys.length === 0 &&
                answer.fields.components.length > 0 &&
                ` · ${answer.fields.components.join(", ")}`}
            </p>
            {answer.isPowerMissing && (
              <p className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                {t(
                  "Ohne Leistung wird die Dauer wie bei der kleinsten Anlage gerechnet. Tragen Sie die Leistung am besten zuerst bei „Alle Angaben“ ein."
                )}
              </p>
            )}
            {answer.requirements.keys.length > 0 && (
              <div className="mt-1">
                <CapabilityChips
                  labels={answer.requirements.keys.map(capLabel)}
                />
              </div>
            )}
            {mode === "auto" && answer.uncoverable.length > 0 && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                {t(
                  `Kein aktives Team kann: ${answer.uncoverable.map(capLabel).join(", ")}. Tragen Sie die Fähigkeiten unter „Teams & Anträge“ ein oder wählen Sie Teams selbst aus.`
                )}
              </p>
            )}
          </div>

          <DurationEditor
            duration={{
              ...answer.duration,
              factors: duration.factors ?? answer.duration.factors,
              fixedDays:
                duration.fixedDays === undefined
                  ? answer.duration.fixedDays
                  : duration.fixedDays || null,
            }}
            onChange={(next) => changeTeams(() => setDuration(next))}
          />

          {existing && (
            <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-medium">
                {t(
                  existing.status === "reserved"
                    ? "Für diese Anfrage sind schon Tage reserviert."
                    : "Diese Anfrage hat schon einen Termin."
                )}
              </p>
              <p className="mt-1">
                {formatDateKey(existing.startDate)} –{" "}
                {formatDateKey(existing.endDate)} (
                {t(workingDaysLabel(existing.workingDays.length))})
              </p>
              {isChanging ? (
                <p className="mt-1">
                  {t("Wählen Sie neue Tage, die alten werden dabei frei.")}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsChanging(true)}
                  className={buttonClasses("secondary", "mt-2")}
                >
                  {t("Verschieben oder ändern")}
                </button>
              )}
            </div>
          )}

          {problem && !chosen && (
            <p role="alert" className="mb-2 text-sm text-red-700">
              {t(problem)}
            </p>
          )}
          {query.isFetching && (
            <p role="status" className="text-sm text-gray-600">
              {t("Freie Tage werden gesucht…")}
            </p>
          )}
          {showsSlots && !query.isFetching && slots.length === 0 && (
            <p className="text-sm text-gray-700">
              {t(
                `Keine freien Tage gefunden.${reserveOnly ? "" : " Versuchen Sie es mit einem anderen Team."}`
              )}
            </p>
          )}
          {showsSlots && slots.length > 0 && (
            <>
              <WhyInfo
                earliestStart={answer.earliestStart}
                leadTimeWeeks={answer.leadTimeWeeks}
              />
              <ul className="flex flex-col gap-1">
                {slots.slice(0, visibleCount).map((slot) => (
                  <li key={slot.startDate}>
                    <SlotButton
                      slot={slot}
                      isChosen={chosen?.startDate === slot.startDate}
                      teams={allTeams}
                      onClick={() => {
                        setProblem(null);
                        setChosen(slot);
                      }}
                    />
                    {chosen?.startDate === slot.startDate && (
                      <ConfirmPlan
                        key={slot.startDate}
                        submitId={submitId}
                        slot={slot}
                        existing={existing}
                        holdDays={answer.holdDays}
                        reserveOnly={reserveOnly}
                        isPowerMissing={answer.isPowerMissing}
                        choice={{
                          ...teamChoice,
                          ...(serviceKeys ? { serviceKeys } : {}),
                          ...(answer.duration.options
                            ? {
                                workFactors: duration.factors,
                                fixedDays:
                                  duration.fixedDays === undefined
                                    ? undefined
                                    : duration.fixedDays || null,
                              }
                            : {}),
                        }}
                        draft={draft}
                        problem={t(problem)}
                        onDraft={(change) => {
                          setProblem(null);
                          setDraft({ ...draft, ...change });
                        }}
                        onBack={() => setChosen(null)}
                        onProblem={(error) => {
                          setProblem(
                            bookingProblem(
                              error,
                              "Nicht gespeichert. Bitte versuchen Sie es noch einmal."
                            )
                          );
                          if (
                            STALE_DAYS.includes((error as any)?.data?.error)
                          ) {
                            setChosen(null);
                            query.refetch();
                          }
                        }}
                        onDone={(mailsFailed) =>
                          mailsFailed ? setIsBookedWithoutMail(true) : onClose()
                        }
                      />
                    )}
                  </li>
                ))}
              </ul>
              {slots.length > visibleCount && (
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((count) => count + FIRST_SLOTS)
                  }
                  className={buttonClasses("flush", "mt-1")}
                >
                  {t(
                    `Mehr Termine anzeigen (${slots.length - visibleCount} weitere)`
                  )}
                </button>
              )}
            </>
          )}
        </>
      )}
    </>
  );
};

/** The question before anything is stored: what is planned and who hears it. */
const ConfirmPlan = ({
  submitId,
  slot,
  existing,
  holdDays,
  reserveOnly,
  isPowerMissing,
  choice,
  draft,
  problem,
  onDraft,
  onBack,
  onProblem,
  onDone,
}: {
  submitId: string;
  slot: AvailableSlot;
  existing: {
    status: string;
    equipmentIds?: string[];
    informCustomer?: boolean;
  } | null;
  holdDays: number;
  reserveOnly: boolean;
  isPowerMissing: boolean;
  choice: Omit<
    Parameters<ReturnType<typeof useScheduleBookingMutation>[0]>[0],
    "submitId" | "startDate"
  >;
  draft: Draft;
  /** Why it was not saved. */
  problem: string | null;
  onDraft: (change: Draft) => void;
  onBack: () => void;
  onProblem: (error: unknown) => void;
  onDone: (mailsFailed: boolean) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const [schedule, scheduling] = useScheduleBookingMutation();
  const [reschedule, rescheduling] = useRescheduleBookingMutation();
  const isBusy = scheduling.isLoading || rescheduling.isLoading;
  const informCustomer =
    draft.informCustomer ?? existing?.informCustomer ?? true;
  // A fixed appointment stays fixed; a day before today cannot be reserved.
  const latestEnd = latestReservationEnd(slot.startDate);
  const mayReserve =
    isOn("bookingHold") && !!latestEnd && existing?.status !== "confirmed";
  const isReserving =
    mayReserve &&
    (reserveOnly || (draft.isReserving ?? existing?.status === "reserved"));
  const isTooSoon = reserveOnly && !mayReserve;
  const [until, setUntil] = useState(
    () => defaultReservationEnd(slot.startDate, holdDays) ?? ""
  );
  const isUntilWrong =
    isReserving &&
    (!isDayKey(until) || until > (latestEnd ?? "") || until < todayInVienna());

  const hasEquipment = isOn("equipment") && !reserveOnly;
  const equipmentIds =
    draft.equipmentIds ?? existing?.equipmentIds?.map(String) ?? [];
  const { equipment, isLoading: isLoadingEquipment } = useEquipmentFor(
    { days: slot.workingDays, submitId },
    { skip: !hasEquipment }
  );
  const taken = takenOf(equipment, equipmentIds);

  const save = async () => {
    const input = {
      submitId,
      startDate: slot.startDate,
      ...choice,
      ...(isReserving ? { reservedUntil: until } : {}),
      ...(hasEquipment ? { equipmentIds } : {}),
      informCustomer,
    };
    const result = existing ? await reschedule(input) : await schedule(input);
    if ("error" in result) {
      onProblem(result.error);
    } else onDone(!!result.data?.data?.mailsFailed);
  };

  return (
    <div
      role="group"
      aria-label={t("Termin bestätigen")}
      className="mb-2 mt-1 rounded-xl border border-cyan-700 bg-white p-3 text-sm shadow-sm"
    >
      <p className="font-medium text-gray-900">
        {t(
          `Montage von ${formatDateKey(slot.startDate)} bis ${formatDateKey(slot.endDate)} ${isReserving ? "reservieren?" : existing ? "übernehmen?" : "buchen?"}`
        )}
      </p>
      {isPowerMissing && (
        <p className="mt-1 text-amber-800">
          {t(
            `Leistung fehlt: Die ${workingDaysLabel(slot.workingDays.length)} sind nur geschätzt.`
          )}
        </p>
      )}

      {isTooSoon && (
        <p className="mt-1 text-red-700">
          {t(
            "Dieser Tag ist zum Reservieren zu nah. Bitte einen späteren wählen."
          )}
        </p>
      )}
      {mayReserve && !reserveOnly && (
        <label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-3 text-gray-900">
          <input
            type="checkbox"
            checked={isReserving}
            onChange={(event) => onDraft({ isReserving: event.target.checked })}
            className="h-5 w-5 shrink-0 accent-cyan-700"
          />
          {t("Nur reservieren, bis der Auftrag kommt")}
        </label>
      )}
      {isReserving && (
        <label className="mt-1 flex flex-wrap items-center gap-2 text-gray-900">
          {t("Reserviert bis")}
          <input
            type="date"
            value={until}
            min={todayInVienna()}
            max={latestEnd ?? undefined}
            onChange={(event) => setUntil(event.target.value)}
            aria-invalid={isUntilWrong}
            className={`${inputClasses} !w-44`}
          />
        </label>
      )}
      {isReserving && (
        <p
          className={`mt-1 ${isUntilWrong ? "text-red-700" : "text-gray-600"}`}
        >
          {t(
            isUntilWrong
              ? `Bitte einen Tag bis ${formatDateKey(latestEnd ?? "")} wählen, vor dem ersten Montagetag.`
              : "Kommt bis dahin kein Auftrag, werden die Tage von selbst wieder frei."
          )}
        </p>
      )}

      {hasEquipment && (
        <EquipmentPicker
          equipment={equipment}
          chosen={equipmentIds}
          onChange={(ids) => onDraft({ equipmentIds: ids })}
        />
      )}
      {taken.length > 0 && (
        <p role="alert" className="mt-1 text-red-700">
          {t(
            `${taken.map((entry) => entry.name).join(", ")}: an diesen Tagen schon vergeben. Bitte abwählen oder andere Tage nehmen.`
          )}
        </p>
      )}

      {!reserveOnly && (
        <InformCustomer
          checked={informCustomer}
          onChange={(checked) => onDraft({ informCustomer: checked })}
        />
      )}
      {problem && (
        <p role="alert" className="mt-2 text-red-700">
          {problem}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={onBack}
          className={buttonClasses("secondary")}
        >
          {t("Zurück")}
        </button>
        <button
          type="button"
          disabled={
            isBusy ||
            isTooSoon ||
            isUntilWrong ||
            isLoadingEquipment ||
            taken.length > 0
          }
          onClick={save}
          className={buttonClasses("primary")}
        >
          {t(
            isBusy
              ? "Einen Moment…"
              : isReserving
                ? "Ja, reservieren"
                : existing
                  ? "Ja, übernehmen"
                  : "Ja, buchen"
          )}
        </button>
      </div>
    </div>
  );
};

const SlotButton = ({
  slot,
  isChosen,
  teams,
  onClick,
}: {
  slot: AvailableSlot;
  isChosen: boolean;
  teams: any[];
  onClick: () => void;
}) => {
  const t = useT();
  const capLabel = useCapabilityLabel();
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      onClick={onClick}
      className="flex min-h-[44px] w-full flex-col gap-1 rounded-lg border border-gray-300 px-3 py-2 text-left text-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700 aria-pressed:border-cyan-700 aria-pressed:bg-cyan-50"
    >
      <span className="flex w-full flex-wrap items-center justify-between gap-x-3">
        <span className="font-medium text-gray-900">
          {formatDateKey(slot.startDate)}
        </span>
        <span className="text-gray-600">
          {t(
            `bis ${formatDateKey(slot.endDate)} (${workingDaysLabel(slot.workingDays.length)})`
          )}
        </span>
      </span>
      {(slot.assignments ?? []).length > 0 && (
        <span className="text-xs text-gray-600">
          {(slot.assignments ?? [])
            .map((part) => {
              const name =
                teams.find((team) => String(team._id) === String(part.teamId))
                  ?.name ?? t("Montageteam");
              return part.capabilities.length
                ? `${name}: ${part.capabilities.map(capLabel).join(", ")}`
                : name;
            })
            .join(" · ")}
          {(slot.uncovered ?? []).length > 0 &&
            t(` · offen: ${(slot.uncovered ?? []).map(capLabel).join(", ")}`)}
        </span>
      )}
    </button>
  );
};

/** Choose the Anfrage by name and place. */
const SubmitSelect = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (submitId: string) => void;
}) => {
  const t = useT();
  const { data, isLoading, isError } = useGetSubmitsQuery(undefined);
  const options = useMemo<{ id: string; label: string }[]>(
    () =>
      (Array.isArray(data?.data) ? data.data : [])
        // Projects of other companies are planned there.
        .filter((submit: any) => !submit.company)
        .map((submit: any) => {
          const { customerName, address } = extractSubmitFields(submit);
          return {
            id: String(submit._id),
            label:
              [customerName, address].filter(Boolean).join(" · ") ||
              submit.emailAddress ||
              t("Ohne Namen"),
          };
        }),
    [data, t]
  );
  return (
    <label className="mb-3 block">
      <span className={labelClasses}>{t("Anfrage")}</span>
      <select
        value={value}
        disabled={isLoading}
        onChange={(event) => onChange(event.target.value)}
        className={inputClasses}
      >
        <option value="">
          {t(
            isLoading
              ? "Anfragen werden geladen…"
              : isError
                ? "Anfragen konnten nicht geladen werden"
                : "Bitte wählen"
          )}
        </option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {t(option.label)}
          </option>
        ))}
      </select>
    </label>
  );
};

const TeamSelect = ({
  teams,
  value,
  exclude,
  onChange,
  label,
  emptyLabel,
}: {
  teams: any[];
  value: string;
  exclude?: string;
  onChange: (teamId: string) => void;
  label: string;
  emptyLabel: string;
}) => {
  const t = useT();
  return (
    <label className="sm:flex-1">
      <span className={labelClasses}>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClasses}
      >
        <option value="">{emptyLabel}</option>
        {teams
          .filter((team) => !exclude || String(team._id) !== exclude)
          .map((team) => (
            <option key={team._id} value={String(team._id)}>
              {team.name}
              {t(team.active === false ? " (nicht aktiv)" : "")}
            </option>
          ))}
      </select>
    </label>
  );
};

/** Why the first free day is so far away. */
const WhyInfo = ({
  earliestStart,
  leadTimeWeeks,
}: {
  earliestStart: string;
  leadTimeWeeks: number;
}) => {
  const t = useT();
  return (
    <details className="mb-2 text-sm text-gray-700">
      <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 text-gray-600">
        <Info className="h-4 w-4" aria-hidden="true" />
        {t(`Warum erst ab ${formatDateKey(earliestStart)}?`)}
      </summary>
      <p className="pb-2">
        {t(
          `Der Vorlauf ist ${leadTimeWeeks} ${leadTimeWeeks === 1 ? "Woche" : "Wochen"}. Angeboten werden nur Tage, an denen ein passendes Team frei ist.`
        )}
      </p>
    </details>
  );
};

export default PlanModal;
