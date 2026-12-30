"use client";

import { useEffect, useMemo, useState } from "react";
import {
  extractSubmitFields,
  extractWorkFacts,
  isPowerMissing,
} from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  extractRequirements,
  labelsForCustomer,
  PublicTeam,
  TeamAssignment,
} from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import {
  MontageSlotCalendar,
  formatDateKey,
} from "../../montage/MontageSlotCalendar";
import {
  TeamAssignmentList,
  TeamPreferenceSelect,
  useCapabilityLabel,
} from "../../montage/TeamAssignmentList";

interface Slot {
  startDate: string;
  endDate: string;
  workingDays: string[];
  assignments?: TeamAssignment[];
  uncovered?: string[];
}

interface DurationRule {
  maxKwp: number | null;
  daysPerTeam: number;
}

interface Explain {
  kWp: number;
  durationDays: number;
  /** Roof, height, Speicher or Wallbox make it longer. */
  hasExtraWork: boolean;
  durationPerTeam: number;
  durationRules: DurationRule[];
  bufferDays: number;
  leadBaseWeeks: number;
  leadHeavyWeeks: number;
  heavyComponents: string[];
}

const RICHTWERT_NOTE =
  "Der angezeigte Termin ist ein Richtwert und wird anhand der verfügbaren " +
  "Montageteams sowie des hinterlegten Regelwerks (Dauer nach Anlagengröße, " +
  "Vorlaufzeit nach Materialumfang) bemessen. Abweichungen sind in beide " +
  "Richtungen möglich (z. B. Wetter, unvorhergesehene Einflüsse).";

/**
 * Funnel form: lets the customer pick a buildable installation start day from
 * live availability and — optionally — a preferred Montageteam. Teams are
 * matched to the chosen components (one team that can do everything, or a
 * combination). The value is stored on `form.selected.montageStartDate` /
 * `montageTeamId` and booked (confirm-on-submit) after the Submit is created.
 * Optional form — never blocks funnel completion.
 */
export function MontageDatePickerForm({
  questionElements,
  questionKey,
  formKey,
  setQuestionElements,
  debouncedCountFormsAndSet,
}: {
  questionElements: any;
  questionKey: string;
  formKey: string;
  setQuestionElements: (updater: (prev: any) => any) => void;
  debouncedCountFormsAndSet?: () => void;
}) {
  const form = questionElements[questionKey].form[formKey];
  const selected = form.selected ?? {};
  const capLabel = useCapabilityLabel();

  // kWp + components from the customer's own funnel answers (advisory; the
  // booking re-derives them server-side from the saved Submit).
  const { kWp, components, requirements, work } = useMemo(() => {
    const f = extractSubmitFields({ data: questionElements });
    const { roofTypes, tilt, height } = extractWorkFacts({
      data: questionElements,
    });
    return {
      // Steep roofs and high buildings may take longer.
      work: {
        ...(roofTypes.length ? { roofs: roofTypes.join(",") } : {}),
        ...(tilt !== null ? { tilt: String(tilt) } : {}),
        ...(height !== null ? { height: String(height) } : {}),
      },
      kWp: f.kWp,
      components: f.components,
      requirements: extractRequirements(questionElements).keys,
    };
  }, [questionElements]);

  const teamId: string = selected.montageTeamId ?? "";
  const [slots, setSlots] = useState<Slot[]>([]);
  const [teams, setTeams] = useState<PublicTeam[]>([]);
  const [uncoverable, setUncoverable] = useState<string[]>([]);
  const [leadTimeWeeks, setLeadTimeWeeks] = useState<number | null>(null);
  const [explain, setExplain] = useState<Explain | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (patch: Record<string, unknown>) => {
    setQuestionElements((prev) => {
      prev[questionKey].form[formKey].selected = {
        ...prev[questionKey].form[formKey].selected,
        ...patch,
      };
      return prev;
    });
    debouncedCountFormsAndSet?.();
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      kWp: String(kWp),
      components: components.join(","),
      requirements: requirements.join(","),
      ...work,
      ...(teamId ? { teamId } : {}),
    });
    fetch(`/api/funnel/montage/availability?${params.toString()}`)
      .then((r) => r.json())
      .then((body) => {
        if (cancelled) return;
        const s: Slot[] = body?.data?.slots ?? [];
        setSlots(s);
        setTeams(body?.data?.teams ?? []);
        setUncoverable(body?.data?.uncoverable ?? []);
        setLeadTimeWeeks(body?.data?.leadTimeWeeks ?? null);
        setExplain(body?.data?.explain ?? null);
      })
      .catch(() => {
        if (!cancelled) setError("Verfügbarkeit konnte nicht geladen werden.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    kWp,
    components.join(","),
    requirements.join(","),
    JSON.stringify(work),
    teamId,
  ]);

  const chosen = selected.montageStartDate as string | undefined;
  const chosenSlot = chosen
    ? slots.find((s) => s.startDate === chosen)
    : undefined;

  // A previously picked day that is no longer offered (e.g. after switching
  // the team) must not be booked silently.
  useEffect(() => {
    if (!loading && chosen && !chosenSlot && slots.length > 0) {
      update({
        montageStartDate: null,
        montageEndDate: null,
        montageWorkingDays: null,
        montageAssignments: null,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, chosen, chosenSlot, slots.length]);

  const pick = (slot: Slot) =>
    update({
      montageStartDate: slot.startDate,
      montageEndDate: slot.endDate,
      montageWorkingDays: slot.workingDays.length,
      // Human-readable "wer macht was" for the confirmation e-mail.
      montageAssignments: (slot.assignments ?? []).map((a) => ({
        team: teams.find((t) => t._id === a.teamId)?.name ?? "",
        components: labelsForCustomer(a.capabilities.map(capLabel)),
      })),
    });

  const chooseTeam = (id: string) =>
    update({
      montageTeamId: id || null,
      montageTeamName: teams.find((t) => t._id === id)?.name ?? null,
    });

  return (
    <div className="col-span-2">
      {teams.length > 0 && (
        <div className="mx-auto mb-4 max-w-sm">
          <TeamPreferenceSelect
            teams={teams}
            value={teamId}
            onChange={chooseTeam}
            requirements={requirements}
          />
        </div>
      )}

      {loading && (
        <p className="text-sm text-gray-400">
          Verfügbare Termine werden geladen…
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && slots.length === 0 && (
        <p className="text-sm text-gray-500">
          {uncoverable.length > 0
            ? `Für ${labelsForCustomer(uncoverable.map(capLabel)).join(", ")} ist derzeit kein Montageteam online buchbar. `
            : teamId
              ? "Mit dem gewählten Montageteam ist derzeit kein Termin frei – wählen Sie „Automatisch“ für mehr Termine. "
              : "Derzeit sind keine Montagetermine verfügbar. "}
          Ihre Anfrage wird trotzdem entgegengenommen — wir melden uns mit einem
          Terminvorschlag.
        </p>
      )}

      {slots.length > 0 && (
        <MontageSlotCalendar
          slots={slots}
          chosen={chosen}
          onPick={(slot) => pick(slot as Slot)}
        />
      )}

      {chosenSlot && (
        <div className="mx-auto mt-3 max-w-sm">
          <p className="text-center text-base font-semibold text-gray-800">
            Gewählter Termin: {formatDateKey(chosenSlot.startDate)} –{" "}
            {formatDateKey(chosenSlot.endDate)}
          </p>
          <div className="mt-3 rounded-xl border border-gray-200 p-3">
            <TeamAssignmentList
              assignments={chosenSlot.assignments ?? []}
              teams={teams}
              uncovered={chosenSlot.uncovered}
              forCustomer
            />
          </div>
        </div>
      )}

      {explain && slots.length > 0 && (
        <div className="mx-auto mt-4 max-w-md rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm leading-relaxed text-gray-700">
          <p className="mb-2 font-semibold text-gray-800">
            So berechnet sich Ihr Termin
          </p>
          <p>
            <span className="font-medium text-gray-800">Dauer:</span>{" "}
            {isPowerMissing(explain.kWp) ? (
              "Die Leistung Ihrer Anlage fehlt noch, deshalb nur geschätzt "
            ) : (
              <>
                Ihre Anlage hat{" "}
                <strong>{explain.kWp.toLocaleString("de-AT")} kWp</strong> →
                voraussichtlich{" "}
              </>
            )}
            <strong>
              {explain.durationDays}{" "}
              {explain.durationDays === 1 ? "Arbeitstag" : "Arbeitstage"}
            </strong>
            {explain.hasExtraWork
              ? " mit dem Mehraufwand an Ihrem Gebäude"
              : ""}
            {explain.bufferDays > 0
              ? ` (inkl. ${explain.bufferDays} Puffertag${explain.bufferDays > 1 ? "e" : ""})`
              : ""}
            , im Kalender farbig markiert.
          </p>
          <p className="mt-2">
            <span className="font-medium text-gray-800">Vorlaufzeit:</span>{" "}
            <strong>{leadTimeWeeks ?? explain.leadBaseWeeks} Wochen</strong>
            {explain.heavyComponents.length > 0
              ? ` – wegen ${explain.heavyComponents.join(", ")} (mehr Materialvorlauf)`
              : ""}
            . Der früheste wählbare Tag ist daher der{" "}
            <strong>{formatDateKey(slots[0].startDate)}</strong>.
          </p>
        </div>
      )}

      <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-gray-600">
        {RICHTWERT_NOTE}
      </p>
    </div>
  );
}

export default MontageDatePickerForm;
