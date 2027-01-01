"use client";

import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import {
  useGetProcessOverviewQuery,
  useStopProcessMutation,
} from "@com.synergy/frontend-backend-dashboard/api/processes";
import { PROCESS_LIMITS } from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import {
  asRead,
  newProcess,
  type Process,
  processErrors,
  startWords,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import {
  processForService,
  SMALL_PROCESSES,
} from "@com.synergy/frontend-backend-dashboard/processes/shipped";
import type { ProcessCounts } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { ChevronRight, Workflow } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChoiceBar } from "../builder/ChoiceBar";
import { useSetupDraft } from "../builder/useSetupDraft";
import { AskFirst } from "../calendar/AskFirst";
import { ProblemText, SelectField } from "../offers/fields";
import { answerText } from "../orders/answerText";
import { useServices } from "../services/useServices";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { Switch } from "../shared/page/Switch";
import { useT } from "../shared/language/useT";
import { LogPanel } from "./LogPanel";
import { ProcessEditor } from "./ProcessEditor";
import { useProcessChoices } from "./useProcessChoices";

const NOBODY: readonly Process[] = [];

const Counts = ({ counts }: { counts?: ProcessCounts }) => {
  const t = useT();
  const { live = 0, stuck = 0, done = 0 } = counts ?? {};
  return (
    <p className="text-sm text-gray-600">
      {[
        t(
          live > stuck
            ? `Läuft gerade ${live - stuck}-mal`
            : "Läuft gerade nicht"
        ),
        t(`${done}-mal fertig in 30 Tagen`),
      ].join(" · ")}
      {stuck > 0 && (
        <span className="font-medium text-amber-900">
          {" · "}
          {t(`${stuck}-mal hängt er`)}
        </span>
      )}
    </p>
  );
};

const Row = ({
  process,
  counts,
  words,
  isSaving,
  onOpen,
  onSwitch,
}: {
  process: Process;
  counts?: ProcessCounts;
  words: string;
  isSaving: boolean;
  onOpen: () => void;
  onSwitch: (isOn: boolean) => void;
}) => {
  const t = useT();
  const [stop, { error, isLoading }] = useStopProcessMutation();
  const nameId = `process-${process.id}`;
  const live = counts?.live ?? 0;
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onOpen}
          className={`group flex min-h-[44px] min-w-0 flex-1 items-start gap-1 rounded text-left ${focusRing}`}
        >
          <span className="min-w-0 flex-1">
            <span
              id={nameId}
              className="block break-words font-medium text-gray-900 group-hover:underline"
            >
              {process.name || t("Ohne Namen")}
            </span>
            <span className="block break-words text-sm text-gray-600">
              {process.note || words}
            </span>
          </span>
          <ChevronRight
            className="mt-0.5 h-5 w-5 shrink-0 text-gray-400"
            aria-hidden="true"
          />
        </button>
        <Switch
          on={process.isOn}
          labelledBy={nameId}
          disabled={isSaving}
          onChange={onSwitch}
        />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        {process.isDraft && (
          <StatusBadge tone="warning">{t("Entwurf, bitte prüfen")}</StatusBadge>
        )}
        <Counts counts={counts} />
      </div>
      {!process.isOn && live > 0 && (
        <div className="mt-1">
          <AskFirst
            className={buttonClasses("flush")}
            disabled={isLoading}
            question={t(
              "Er beginnt nicht mehr neu. Auch beenden, was noch läuft?"
            )}
            yes={t("Ja, beenden")}
            onYes={() => stop(process.id)}
          >
            {t("Laufende beenden")}
          </AskFirst>
          <ProblemText>{error && t(answerText(error))}</ProblemText>
        </div>
      )}
    </li>
  );
};

/** „Abläufe“: what goes on by itself, from the first to the last step. */
export const ProcessesPage = () => {
  const t = useT();
  const draft = useSetupDraft("processes");
  const services = useServices();
  const { data: overview } = useGetProcessOverviewQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const wanted = useSearchParams()?.get("ablauf") ?? null;
  const [view, setView] = useState<"list" | "log">(wanted ? "log" : "list");
  const [openId, setOpenId] = useState<string | null>(null);
  const { value } = draft;
  const choices = useProcessChoices(value?.processes ?? NOBODY, null);
  if (!value) return <SettingsLoading query={draft.query} />;

  const { processes, isPaused } = value;
  const withPart = (id: string, part: Partial<Process>) => ({
    ...value,
    processes: processes.map((process) =>
      process.id === id ? { ...process, ...part } : process
    ),
  });
  const add = (process: Process) => {
    const id = newKey("ablauf");
    draft.change({ ...value, processes: [...processes, { ...process, id }] });
    setOpenId(id);
  };

  const open = processes.find(({ id }) => id === openId);
  if (open) {
    const prefix = `${open.id}.`;
    return (
      <ProcessEditor
        key={open.id}
        process={open}
        processes={processes}
        isStored={!!draft.stored?.processes.some(({ id }) => id === open.id)}
        isDirty={draft.row.isDirty}
        sentErrors={Object.fromEntries(
          Object.entries(draft.errors).flatMap(([key, text]) =>
            key.startsWith(prefix) && text
              ? [[key.slice(prefix.length), text]]
              : []
          )
        )}
        saveRow={<SaveRow {...draft.row} />}
        onChange={(part) => draft.change(withPart(open.id, part))}
        onBack={() => {
          draft.row.onDiscard();
          setOpenId(null);
        }}
        onCopy={() =>
          add({
            ...open,
            name: t(`${open.name} (Kopie)`).slice(0, PROCESS_LIMITS.name),
            isOn: false,
            isDraft: true,
          })
        }
        onRemove={async () => {
          const isThere = draft.stored?.processes.some(
            ({ id }) => id === open.id
          );
          if (!isThere) {
            draft.row.onDiscard();
            setOpenId(null);
            return;
          }
          const isGone = await draft.submit({
            ...value,
            processes: processes.filter(({ id }) => id !== open.id),
          });
          if (isGone) setOpenId(null);
        }}
      />
    );
  }

  const switchTo = (process: Process, isOn: boolean) => {
    const isReady =
      !isOn ||
      !Object.keys(
        processErrors(
          asRead(process),
          processes.map(({ id }) => id)
        )
      ).length;
    if (isReady) void draft.submit(withPart(process.id, { isOn }));
    else {
      // What is missing has to be seen.
      draft.change(withPart(process.id, { isOn }));
      setOpenId(process.id);
    }
  };
  const templates = [
    ...services
      .filter(({ isOn }) => isOn)
      .map(({ key, name }) => processForService({ key, name })),
    ...SMALL_PROCESSES,
  ];
  const isFull = processes.length >= PROCESS_LIMITS.processes;
  return (
    <>
      <ChoiceBar
        label={t("Ansicht")}
        choices={[
          { key: "list", name: t("Abläufe") },
          { key: "log", name: t("Protokoll") },
        ]}
        value={view}
        onChange={setView}
      />
      {view === "log" ? (
        <LogPanel wanted={wanted} />
      ) : (
        <>
          {processes.length > 0 && (
            <div
              className={`mb-4 flex items-center justify-between gap-3 rounded-xl p-3 ${isPaused ? "bg-amber-50" : "bg-gray-50"}`}
            >
              <p className="min-w-0 text-sm text-gray-900">
                <span id="processes-paused" className="font-medium">
                  {t("Alle Abläufe anhalten")}
                </span>
                <span className="block text-gray-600">
                  {t(
                    isPaused
                      ? "Nichts beginnt und nichts geht weiter, bis Sie wieder ausschalten."
                      : "Für den Notfall: Nichts beginnt neu, und was läuft, wartet."
                  )}
                </span>
              </p>
              <Switch
                on={isPaused}
                labelledBy="processes-paused"
                disabled={draft.row.isSaving}
                onChange={(next) =>
                  void draft.submit({ ...value, isPaused: next })
                }
              />
            </div>
          )}
          {draft.row.problem && (
            <ProblemText className="mb-3">{t(draft.row.problem)}</ProblemText>
          )}
          {processes.length === 0 ? (
            <EmptyState icon={Workflow} title={t("Noch keine Abläufe")}>
              {t(
                "Ein Ablauf erledigt Schritt für Schritt, was sich bei jedem Projekt wiederholt. Am einfachsten beginnen Sie mit einer Vorlage. Sie läuft erst, wenn Sie sie geprüft und eingeschaltet haben."
              )}
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {processes.map((process) => (
                <Row
                  key={process.id}
                  process={process}
                  counts={overview?.data.counts[process.id]}
                  words={startWords(process, choices.names, t)}
                  isSaving={draft.row.isSaving}
                  onOpen={() => setOpenId(process.id)}
                  onSwitch={(isOn) => switchTo(process, isOn)}
                />
              ))}
            </ul>
          )}
          {isFull ? (
            <p className="mt-4 text-sm text-gray-600">
              {t(`Höchstens ${PROCESS_LIMITS.processes} Abläufe.`)}
            </p>
          ) : (
            <SelectField
              className="mt-4 max-w-md"
              label={t("Neuer Ablauf")}
              value=""
              empty={t("Womit beginnen? …")}
              options={Object.fromEntries([
                ["empty", t("Leer beginnen")],
                ...templates.map(({ origin, name }) => [
                  origin,
                  t(`Vorlage: ${name}`),
                ]),
              ])}
              onChange={(chosen) => {
                const template = templates.find(
                  ({ origin }) => origin === chosen
                );
                if (template) add(template);
                else if (chosen) add(newProcess(""));
              }}
            />
          )}
        </>
      )}
    </>
  );
};

export default ProcessesPage;
