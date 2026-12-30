"use client";

import {
  STEP_PHASES,
  textOfTemplateStep,
} from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import {
  TEMPLATE_CONDITIONS,
  type TemplateCondition,
} from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
import { TEMPLATE_LIMITS } from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import { useId } from "react";
import { buttonClasses, focusRing, inputClasses } from "../shared/page/classes";
import {
  type DraftStep,
  type DraftTask,
  emptyTask,
  movedEntry,
} from "./templateDraft";

const iconButton = buttonClasses("quiet", "shrink-0 px-2.5");
const checkboxClasses =
  "h-5 w-5 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700";

const ConditionSelect = ({
  value,
  label,
  onChange,
}: {
  value: TemplateCondition | null;
  label: string;
  onChange: (value: TemplateCondition | null) => void;
}) => (
  <select
    aria-label={label}
    value={value ?? ""}
    onChange={(event) =>
      onChange((event.target.value || null) as TemplateCondition | null)
    }
    className={inputClasses}
  >
    <option value="">immer</option>
    {(Object.keys(TEMPLATE_CONDITIONS) as TemplateCondition[]).map((key) => (
      <option key={key} value={key}>
        {TEMPLATE_CONDITIONS[key].label}
      </option>
    ))}
  </select>
);

/** Up, down, delete — of a step or a task. */
const PlaceButtons = ({
  name,
  isFirst,
  isLast,
  onMove,
  onDelete,
}: {
  name: string;
  isFirst: boolean;
  isLast: boolean;
  onMove: (direction: "up" | "down") => void;
  onDelete: () => void;
}) => (
  <div className="flex shrink-0">
    <button
      type="button"
      disabled={isFirst}
      onClick={() => onMove("up")}
      className={iconButton}
    >
      <ArrowUp className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{name} nach oben</span>
    </button>
    <button
      type="button"
      disabled={isLast}
      onClick={() => onMove("down")}
      className={iconButton}
    >
      <ArrowDown className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{name} nach unten</span>
    </button>
    <button type="button" onClick={onDelete} className={iconButton}>
      <Trash2 className="h-4 w-4 text-red-700" aria-hidden="true" />
      <span className="sr-only">{name} löschen</span>
    </button>
  </div>
);

/** One step of a Vorlage: its name in a row, everything else to open. */
export const TemplateStepEditor = ({
  step,
  number,
  isFirst,
  isLast,
  isOpen,
  onToggle,
  onChange,
  onMove,
  onDelete,
}: {
  step: DraftStep;
  number: number;
  isFirst: boolean;
  isLast: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onChange: (change: Partial<DraftStep>) => void;
  onMove: (direction: "up" | "down") => void;
  onDelete: () => void;
}) => {
  const id = useId();
  const name = step.title.trim() || `Schritt ${number}`;
  const preview = textOfTemplateStep(step);
  const changeTask = (taskId: number, change: Partial<DraftTask>) =>
    onChange({
      tasks: step.tasks.map((task) =>
        task.id === taskId ? { ...task, ...change } : task
      ),
    });

  return (
    <li className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-x-1 px-2 py-1 sm:flex-nowrap">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={onToggle}
          className={`flex min-h-[44px] min-w-0 flex-1 basis-60 items-center gap-2 rounded-lg px-2 text-left ${focusRing}`}
        >
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
          />
          <span className="min-w-0">
            <span className="block break-words font-medium text-gray-900">
              {number}. {name}
            </span>
            <span className="block text-xs text-gray-600">
              {[
                step.tasks.length === 1
                  ? "1 Aufgabe"
                  : `${step.tasks.length} Aufgaben`,
                step.when && TEMPLATE_CONDITIONS[step.when].label,
                step.informCustomer && "Kunden informieren",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </button>
        <PlaceButtons
          name={name}
          isFirst={isFirst}
          isLast={isLast}
          onMove={onMove}
          onDelete={onDelete}
        />
      </div>

      {isOpen && (
        <div id={id} className="space-y-5 border-t border-gray-100 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-gray-900">
              <span className="mb-1 block">Name des Schritts</span>
              <input
                type="text"
                value={step.title}
                maxLength={TEMPLATE_LIMITS.title}
                onChange={(event) => onChange({ title: event.target.value })}
                className={inputClasses}
              />
            </label>
            <div className="text-sm font-medium text-gray-900">
              <span className="mb-1 block">Vorgeschlagen</span>
              <ConditionSelect
                label="Schritt vorgeschlagen"
                value={step.when}
                onChange={(when) => onChange({ when })}
              />
            </div>
          </div>

          <fieldset>
            <legend className="mb-1 text-sm font-semibold text-gray-900">
              Aufgaben
            </legend>
            <p className="mb-2 text-sm text-gray-600">
              Kunden sehen sie nicht. {"{Material}"}, {"{Geräte}"} und{" "}
              {"{jedes Gerät}"} werden aus der Anfrage ausgefüllt.
            </p>
            <ul className="space-y-3">
              {step.tasks.map((task, index) => (
                <li
                  key={task.id}
                  className="rounded-lg border border-gray-200 p-2"
                >
                  <div className="flex items-start gap-1">
                    <input
                      type="text"
                      aria-label={`Aufgabe ${index + 1}`}
                      value={task.title}
                      maxLength={TEMPLATE_LIMITS.title}
                      onChange={(event) =>
                        changeTask(task.id, { title: event.target.value })
                      }
                      className={inputClasses}
                    />
                    <PlaceButtons
                      name={`Aufgabe ${index + 1}`}
                      isFirst={index === 0}
                      isLast={index === step.tasks.length - 1}
                      onMove={(direction) =>
                        onChange({
                          tasks: movedEntry(step.tasks, task.id, direction),
                        })
                      }
                      onDelete={() =>
                        onChange({
                          tasks: step.tasks.filter(
                            (other) => other.id !== task.id
                          ),
                        })
                      }
                    />
                  </div>
                  <div className="mt-1 grid items-center gap-x-4 sm:grid-cols-2">
                    <ConditionSelect
                      label={`Aufgabe ${index + 1} vorgeschlagen`}
                      value={task.when}
                      onChange={(when) => changeTask(task.id, { when })}
                    />
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-900">
                      <input
                        type="checkbox"
                        checked={task.needsPhoto}
                        onChange={(event) =>
                          changeTask(task.id, {
                            needsPhoto: event.target.checked,
                          })
                        }
                        className={checkboxClasses}
                      />
                      Foto nötig
                    </label>
                  </div>
                </li>
              ))}
            </ul>
            {step.tasks.length < TEMPLATE_LIMITS.tasks && (
              <button
                type="button"
                onClick={() =>
                  onChange({ tasks: [...step.tasks, emptyTask()] })
                }
                className={buttonClasses("secondary", "mt-2")}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Aufgabe hinzufügen
              </button>
            )}
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-semibold text-gray-900">
              Was Kunden lesen
            </legend>
            <label className="block text-sm font-medium text-gray-900">
              <span className="mb-1 block">
                Was passiert in diesem Schritt?
              </span>
              <textarea
                rows={2}
                value={step.meaning}
                maxLength={TEMPLATE_LIMITS.text}
                onChange={(event) => onChange({ meaning: event.target.value })}
                className={inputClasses}
              />
              {!step.meaning.trim() && (
                <span className="mt-1 block font-normal text-gray-600">
                  Leer: Kunden sehen nur den Namen „{name}“.
                </span>
              )}
            </label>
            <label className="block text-sm font-medium text-gray-900">
              <span className="mb-1 block">Muss der Kunde etwas tun?</span>
              <textarea
                rows={2}
                value={step.customer}
                maxLength={TEMPLATE_LIMITS.text}
                onChange={(event) => onChange({ customer: event.target.value })}
                className={inputClasses}
              />
              {!step.customer.trim() && (
                <span className="mt-1 block font-normal text-gray-600">
                  Leer: Kunden lesen „{preview.customer}“
                </span>
              )}
            </label>
            <label className="block text-sm font-medium text-gray-900 sm:max-w-xs">
              <span className="mb-1 block">Abschnitt im Balken</span>
              <select
                value={step.phase ?? ""}
                onChange={(event) =>
                  onChange({
                    phase:
                      event.target.value === ""
                        ? null
                        : Number(event.target.value),
                  })
                }
                className={inputClasses}
              >
                <option value="">keiner</option>
                {STEP_PHASES.map((phase, index) => (
                  <option key={phase} value={index}>
                    {phase}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-900">
              <input
                type="checkbox"
                checked={step.informCustomer}
                onChange={(event) =>
                  onChange({ informCustomer: event.target.checked })
                }
                className={checkboxClasses}
              />
              „Kunden per E-Mail informieren“ ist beim Weiterschalten schon
              angehakt
            </label>
          </fieldset>
        </div>
      )}
    </li>
  );
};

export default TemplateStepEditor;
