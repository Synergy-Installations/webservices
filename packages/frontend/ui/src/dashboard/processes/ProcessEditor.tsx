"use client";

import { PROCESS_LIMITS } from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import {
  asRead,
  type Process,
  processErrors,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import {
  findBlock,
  insertBlock,
} from "@com.synergy/frontend-backend-dashboard/processes/tree";
import { ArrowLeft } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { ChoiceBar } from "../builder/ChoiceBar";
import { AskFirst } from "../calendar/AskFirst";
import { MoreMenu, TextField } from "../offers/fields";
import { buttonClasses } from "../shared/page/classes";
import { Switch } from "../shared/page/Switch";
import { useT } from "../shared/language/useT";
import { AddBlockDialog, BlockDialog } from "./BlockDialogs";
import { LogPanel } from "./LogPanel";
import { type Place, ProcessDiagram } from "./ProcessDiagram";
import { TryPanel } from "./TryPanel";
import { useProcessChoices } from "./useProcessChoices";

type View = "build" | "try" | "log";

/** One „Ablauf“: its blocks from top to bottom, a trial and its log. */
export const ProcessEditor = ({
  process,
  processes,
  isStored,
  isDirty,
  sentErrors,
  saveRow,
  onChange,
  onBack,
  onCopy,
  onRemove,
}: {
  process: Process;
  processes: readonly Process[];
  isStored: boolean;
  isDirty: boolean;
  /** What the server found, by the same names. */
  sentErrors: Record<string, string>;
  saveRow: React.ReactNode;
  onChange: (part: Partial<Process>) => void;
  /** Also throws away what is not saved. */
  onBack: () => void;
  onCopy: () => void;
  onRemove: () => void;
}) => {
  const t = useT();
  const switchId = useId();
  const choices = useProcessChoices(processes, process);
  const [view, setView] = useState<View>("build");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<Place | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  useEffect(() => {
    if (!isDirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isDirty]);

  const errors = useMemo(
    () => ({
      ...sentErrors,
      ...processErrors(
        asRead(process),
        processes.map(({ id }) => id)
      ),
    }),
    [sentErrors, process, processes]
  );
  const missing = Object.keys(errors).length;
  const open =
    openId && openId !== "start" && findBlock(process.blocks, openId);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {isDirty ? (
          <AskFirst
            className={buttonClasses("quiet")}
            question={t("Ihre Änderungen sind noch nicht gespeichert.")}
            yes={t("Ohne Speichern zurück")}
            onYes={onBack}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            {t("Alle Abläufe")}
          </AskFirst>
        ) : (
          <button
            type="button"
            onClick={onBack}
            className={buttonClasses("quiet")}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            {t("Alle Abläufe")}
          </button>
        )}
        <MoreMenu
          about={process.name || t("Ohne Namen")}
          actions={[
            isStored && !isDirty && { label: t("Kopieren"), onClick: onCopy },
            {
              label: t("Ablauf löschen"),
              onClick: () => setIsRemoving(true),
              isDanger: true,
            },
          ]}
        />
      </div>
      {isRemoving && (
        <div
          role="group"
          aria-label={t("Ablauf löschen")}
          className="mb-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-900"
        >
          <p className="mb-2">
            {t(
              "Diesen Ablauf löschen? Was gerade läuft, läuft zu Ende. Das Protokoll bleibt."
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRemove}
              className={buttonClasses("danger")}
            >
              {t("Ja, löschen")}
            </button>
            <button
              type="button"
              onClick={() => setIsRemoving(false)}
              className={buttonClasses("quiet")}
            >
              {t("Abbrechen")}
            </button>
          </div>
        </div>
      )}
      <div className="mb-4 max-w-2xl space-y-3">
        <TextField
          label={t("Name")}
          value={process.name}
          maxLength={PROCESS_LIMITS.name}
          error={t(errors.name)}
          onChange={(name) => onChange({ name })}
        />
        <TextField
          label={t("Wofür ist er gut? (freiwillig)")}
          value={process.note}
          maxLength={PROCESS_LIMITS.text}
          onChange={(note) => onChange({ note })}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id={switchId} className="min-w-0 text-sm text-gray-900">
            {t("Eingeschaltet")}
            {process.isOn && missing > 0 && (
              <span className="block text-amber-900">
                {t(
                  "Zum Speichern bitte zuerst ergänzen, was unten markiert ist."
                )}
              </span>
            )}
          </p>
          <Switch
            on={process.isOn}
            labelledBy={switchId}
            onChange={(isOn) => onChange({ isOn })}
          />
        </div>
      </div>
      <div>
        <ChoiceBar
          label={t("Ansicht")}
          choices={[
            { key: "build", name: t("Aufbau") },
            { key: "try", name: t("Probelauf") },
            ...(isStored
              ? [{ key: "log" as const, name: t("Protokoll") }]
              : []),
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {view === "build" && (
        <ProcessDiagram
          process={process}
          names={choices.names}
          errors={errors}
          onOpen={setOpenId}
          onAdd={setAdding}
        />
      )}
      {view === "try" &&
        (process.blocks.length ? (
          // Another build needs another trial.
          <TryPanel
            key={JSON.stringify([process.trigger, process.blocks])}
            process={process}
          />
        ) : (
          <p className="text-sm text-gray-700">{t(errors.blocks)}</p>
        ))}
      {view === "log" && <LogPanel processId={process.id} />}
      {/* A long process would end far below what was just changed. */}
      <div
        className={`max-w-2xl pb-3 ${isDirty ? "sticky bottom-0 z-10 bg-gray-50/95" : ""}`}
      >
        {saveRow}
      </div>
      {adding && (
        <AddBlockDialog
          onClose={() => setAdding(null)}
          onAdd={(block) => {
            onChange({
              blocks: insertBlock(
                process.blocks,
                adding.place,
                adding.index,
                block
              ),
            });
            setAdding(null);
            setOpenId(block.id);
          }}
        />
      )}
      {(openId === "start" || open) && (
        <BlockDialog
          key={openId}
          process={process}
          block={open || null}
          choices={choices}
          errors={errors}
          isStored={isStored}
          onChange={onChange}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
};

export default ProcessEditor;
