import {
  REQUIRED_FROM,
  REQUIREMENT_KINDS,
  type RequiredFrom,
  type RequirementKind,
  type Service,
  SERVICE_LIMITS,
  type ServiceRequirement,
} from "@com.synergy/frontend-backend-dashboard/services/definition";
import { normalizeLabel } from "@com.synergy/frontend-backend-dashboard/templates/normalizeLabel";
import { STEP_PHASES } from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import { ChevronDown, Plus } from "lucide-react";
import { useState } from "react";
import { checkClasses } from "../builder/formClasses";
import { AskFirst } from "../calendar/AskFirst";
import { ConditionSelect } from "../orders/ConditionSelect";
import { Field, TextArea, TextField } from "../orders/Field";
import { buttonClasses, focusRing, inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { newRequirement } from "./serviceEditing";
import { ServicePicture } from "./ServicePicture";

const entries = <K extends string>(labels: Record<K, string>) =>
  Object.entries(labels) as [K, string][];

const RequirementForm = ({
  requirement,
  stepTitles,
  onChange,
  onRemove,
}: {
  requirement: ServiceRequirement;
  stepTitles: readonly string[];
  onChange: (part: Partial<ServiceRequirement>) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  const { title, kind, from, phase, step } = requirement;
  const isListed = stepTitles.some(
    (name) => normalizeLabel(name) === normalizeLabel(step)
  );
  return (
    <div className="space-y-4 border-t border-gray-200 p-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Was wird gebraucht?")}>
          <select
            value={kind}
            onChange={({ target }) =>
              onChange({ kind: target.value as RequirementKind })
            }
            className={inputClasses}
          >
            {entries(REQUIREMENT_KINDS).map(([key, name]) => (
              <option key={key} value={key}>
                {t(name)}
              </option>
            ))}
          </select>
        </Field>
        <TextField
          label={t("Name")}
          value={title}
          maxLength={SERVICE_LIMITS.title}
          placeholder={t("z. B. Zählerkasten, offen")}
          onChange={(next) => onChange({ title: next })}
        />
        <Field label={t("Von wem?")}>
          <select
            value={from}
            onChange={({ target }) =>
              onChange({ from: target.value as RequiredFrom })
            }
            className={inputClasses}
          >
            {entries(REQUIRED_FROM).map(([key, name]) => (
              <option key={key} value={key}>
                {t(name)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Bis wann?")}>
          <select
            value={step ? `s:${step}` : `p:${phase}`}
            onChange={({ target }) => {
              const value = target.value.slice(2);
              onChange(
                target.value.startsWith("p:")
                  ? { phase: Number(value), step: "" }
                  : { step: value }
              );
            }}
            className={inputClasses}
          >
            <optgroup label={t("Abschnitt")}>
              {STEP_PHASES.map((name, index) => (
                <option key={name} value={`p:${index}`}>
                  {t(name)}
                </option>
              ))}
            </optgroup>
            <optgroup label={t("Schritt")}>
              {step && !isListed && <option value={`s:${step}`}>{step}</option>}
              {stepTitles.map((name) => (
                <option key={name} value={`s:${name}`}>
                  {name}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
      </div>
      <TextArea
        label={t("Hinweis (freiwillig)")}
        value={requirement.hint}
        rows={2}
        maxLength={SERVICE_LIMITS.long}
        placeholder={t("So sieht ein gutes Foto aus: …")}
        onChange={(hint) => onChange({ hint })}
      />
      {kind === "photo" && (
        <ServicePicture
          picture={requirement.picture}
          title={title}
          onChange={(picture) => onChange({ picture })}
        />
      )}
      <Field label={t("Wann wird es gebraucht?")}>
        <ConditionSelect
          label={t("Wann wird es gebraucht?")}
          onlyValues
          value={requirement.when}
          onChange={(when) =>
            onChange({ when: typeof when === "string" ? null : when })
          }
        />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900">
          <input
            type="checkbox"
            checked={requirement.isRequired}
            onChange={({ target }) => onChange({ isRequired: target.checked })}
            className={checkClasses}
          />
          {t("Ohne das geht es nicht weiter")}
        </label>
        <AskFirst
          className={buttonClasses("quiet", "!text-red-700")}
          question={t("Entfernen?")}
          yes={t("Ja, entfernen")}
          onYes={onRemove}
        >
          {t("Entfernen")}
        </AskFirst>
      </div>
    </div>
  );
};

/** Photos, documents and answers a project of this service needs. */
export const RequirementsPart = ({
  service,
  stepTitles,
  error,
  onChange,
}: {
  service: Service;
  stepTitles: readonly string[];
  error?: string;
  onChange: (part: Partial<Service>) => void;
}) => {
  const t = useT();
  const [openId, setOpenId] = useState<string | null>(null);
  const { requirements } = service;
  const set = (id: string, part: Partial<ServiceRequirement>) =>
    onChange({
      requirements: requirements.map((entry) =>
        entry.id === id ? { ...entry, ...part } : entry
      ),
    });
  return (
    <div>
      {requirements.length === 0 && (
        <p className="text-sm text-gray-700">
          {t(
            "Noch nichts. Hier steht, welche Fotos, Unterlagen und Antworten Sie für diese Leistung brauchen."
          )}
        </p>
      )}
      <ul className="space-y-2">
        {requirements.map((entry) => {
          const isOpen = entry.id === openId || !entry.title;
          return (
            <li
              key={entry.id}
              className="rounded-lg border border-gray-200 bg-white"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : entry.id)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${focusRing}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium text-gray-900">
                    {entry.title || t("Ohne Namen")}
                  </span>
                  <span className="block text-sm text-gray-600">
                    {[
                      t(REQUIREMENT_KINDS[entry.kind]),
                      t(REQUIRED_FROM[entry.from]),
                      entry.step || t(STEP_PHASES[entry.phase]),
                      t(entry.isRequired ? "Pflicht" : "freiwillig"),
                    ].join(" · ")}
                  </span>
                  {entry.when?.words && (
                    <span className="block text-sm text-gray-600">
                      {t(`wenn gilt: ${entry.when.words}`)}
                    </span>
                  )}
                </span>
                <ChevronDown
                  aria-hidden
                  className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {isOpen && (
                <RequirementForm
                  requirement={entry}
                  stepTitles={stepTitles}
                  onChange={(part) => {
                    // Stays open while the name is being typed.
                    setOpenId(entry.id);
                    set(entry.id, part);
                  }}
                  onRemove={() =>
                    onChange({
                      requirements: requirements.filter(
                        ({ id }) => id !== entry.id
                      ),
                    })
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {requirements.length < SERVICE_LIMITS.requirements && (
        <button
          type="button"
          onClick={() => {
            const entry = newRequirement(requirements);
            onChange({ requirements: [...requirements, entry] });
            setOpenId(entry.id);
          }}
          className={buttonClasses("secondary", "mt-3")}
        >
          <Plus className="h-4 w-4" aria-hidden />
          {t("Hinzufügen")}
        </button>
      )}
    </div>
  );
};

export default RequirementsPart;
