"use client";

import { useGetStepTemplatesQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import {
  FORM_ICON_KEYS,
  FORM_ICONS,
  isFormIcon,
} from "@com.synergy/frontend-backend-dashboard/forms/icons";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  type Service,
  SERVICE_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/services/definition";
import {
  serviceFrom,
  withKeys,
} from "@com.synergy/frontend-backend-dashboard/services/newService";
import { SHIPPED_TEMPLATES } from "@com.synergy/frontend-backend-dashboard/services/shippedTemplates";
import { ArrowDown, ArrowUp, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { FormIcon } from "../../ownForms/icons";
import { ChoiceBar } from "../builder/ChoiceBar";
import { Pick } from "../builder/rules/RuleInputs";
import { useSetupDraft } from "../builder/useSetupDraft";
import { WithPreview } from "../builder/WithPreview";
import { AskFirst } from "../calendar/AskFirst";
import { Field, TextField } from "../orders/Field";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { Switch } from "../shared/page/Switch";
import { useT } from "../shared/language/useT";
import { CombinedForm } from "./CombinedForm";
import { QuestionnairePart } from "./QuestionnairePart";
import { RequirementsPart } from "./RequirementsPart";
import {
  errorsOf,
  moved,
  newServiceChoices,
  shippedChoices,
} from "./serviceEditing";
import { ServicePreview } from "./ServicePreview";
import { SizePart } from "./SizePart";
import { StepsPart } from "./StepsPart";
import { TextsPart } from "./TextsPart";

const TABS = {
  general: "Allgemein",
  questionnaire: "Fragebogen",
  steps: "Schritte",
  requirements: "Anforderungen",
  size: "Größe und Team",
  texts: "Texte für Kunden",
} as const;
type Tab = keyof typeof TABS;
/** In which tab a problem is. */
const TAB_OF: Record<string, Tab> = {
  name: "general",
  templates: "steps",
  requirements: "requirements",
  measure: "size",
};

/** All Vorlagen, also those of services nobody has saved yet. */
function useTemplates() {
  const { data } = useGetStepTemplatesQuery();
  const stored = data?.data.templates ?? [];
  return {
    templates: [
      ...stored,
      ...Object.values(SHIPPED_TEMPLATES).filter(
        ({ key }) => !stored.some((template) => template.key === key)
      ),
    ],
    standardKey: stored.find(({ isStandard }) => isStandard)?.key ?? "",
  };
}

const GeneralPart = ({
  service,
  error,
  onChange,
}: {
  service: Service;
  error?: string;
  onChange: (part: Partial<Service>) => void;
}) => {
  const t = useT();
  return (
    <div className="space-y-4">
      <TextField
        label={t("Name")}
        value={service.name}
        maxLength={SERVICE_LIMITS.name}
        onChange={(name) => onChange({ name })}
      />
      {error && (
        <p role="alert" className="!mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
      <TextField
        label={t("Kurze Beschreibung")}
        value={service.description}
        maxLength={SERVICE_LIMITS.text}
        placeholder={t("Ein Satz für Ihre Kunden")}
        onChange={(description) => onChange({ description })}
      />
      <Field label={t("Symbol")}>
        <span className="flex items-center gap-2">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-cyan-800">
            <FormIcon name={service.icon} className="h-6 w-6" />
          </span>
          <select
            value={service.icon}
            onChange={({ target }) => {
              if (isFormIcon(target.value)) onChange({ icon: target.value });
            }}
            className={inputClasses}
          >
            {FORM_ICON_KEYS.map((key) => (
              <option key={key} value={key}>
                {t(FORM_ICONS[key])}
              </option>
            ))}
          </select>
        </span>
      </Field>
    </div>
  );
};

const ServiceForm = ({
  service,
  isStored,
  errors,
  onChange,
  onLink,
  onRemove,
}: {
  service: Service;
  isStored: boolean;
  errors: Record<string, string | undefined>;
  onChange: (part: Partial<Service>) => void;
  onLink: (formId: string, isNew: boolean) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  const [tab, setTab] = useState<Tab>("general");
  const { templates, standardKey } = useTemplates();
  const wrong = Object.keys(errors).map((field) => TAB_OF[field]);
  const stepTitles = Array.from(
    new Set(
      service.templates.flatMap(
        ({ key }) =>
          templates
            .find((template) => template.key === (key || standardKey))
            ?.steps.map(({ title }) => title) ?? []
      )
    )
  );
  return (
    <WithPreview
      previewTitle={t("So sieht es der Kunde")}
      preview={<ServicePreview service={service} />}
    >
      {service.isDraft && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="min-w-0 flex-1 basis-60">
            {t(
              "Entwurf, bitte prüfen: Fragen, Schritte und Texte sind ein Anfang und müssen zu Ihrer Firma passen."
            )}
          </p>
          <button
            type="button"
            onClick={() => onChange({ isDraft: false })}
            className={buttonClasses("secondary")}
          >
            {t("Habe ich geprüft")}
          </button>
        </div>
      )}
      <ChoiceBar
        label={t("Teil der Leistung")}
        value={tab}
        choices={(Object.keys(TABS) as Tab[]).map((key) => ({
          key,
          name: t(TABS[key]),
          ...(wrong.includes(key) ? { mark: "!" } : {}),
        }))}
        onChange={setTab}
      />
      {tab === "general" && (
        <GeneralPart
          service={service}
          error={errors.name}
          onChange={onChange}
        />
      )}
      {tab === "questionnaire" && (
        <QuestionnairePart
          service={service}
          isStored={isStored}
          onLink={onLink}
        />
      )}
      {tab === "steps" && (
        <StepsPart
          service={service}
          templates={templates}
          standardKey={standardKey}
          error={errors.templates}
          onChange={onChange}
        />
      )}
      {tab === "requirements" && (
        <RequirementsPart
          service={service}
          stepTitles={stepTitles}
          error={errors.requirements}
          onChange={onChange}
        />
      )}
      {tab === "size" && (
        <SizePart
          service={service}
          error={errors.measure}
          onChange={onChange}
        />
      )}
      {tab === "texts" && <TextsPart service={service} onChange={onChange} />}
      <AskFirst
        className={buttonClasses("flush", "mt-5 !text-red-700")}
        question={t("Leistung löschen?")}
        yes={t("Ja, löschen")}
        onYes={onRemove}
      >
        {t("Leistung löschen")}
      </AskFirst>
    </WithPreview>
  );
};

/** „Leistungen“: what the company offers. */
export const ServicesEditor = () => {
  const t = useT();
  const { isOn } = useFeatures();
  const draft = useSetupDraft("services");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const { value } = draft;
  if (!value) return <SettingsLoading query={draft.query} />;

  const { services } = value;
  const stored = draft.stored?.services ?? [];
  const change = (next: Service[]) => draft.change({ services: next });
  const edit = (key: string, part: Partial<Service>) =>
    change(
      services.map((service) =>
        service.key === key ? { ...service, ...part } : service
      )
    );
  /** New ones get their key from the name they have now. */
  const save = (next: Service[] = services) => {
    const final = withKeys(next, stored);
    const open = next.findIndex(({ key }) => key === openKey);
    if (open >= 0) setOpenKey(final[open].key);
    change(final);
    void draft.submit({ services: final });
  };
  const ready = shippedChoices(services);
  const add = (choice: string) => {
    const service = serviceFrom(choice, services, t("Neue Leistung"));
    change([...services, service]);
    setOpenKey(service.key);
  };
  const link = (key: string, formId: string, isNew: boolean) => {
    const next = services.map((service) =>
      service.key === key
        ? { ...service, questionnaire: { ...service.questionnaire, formId } }
        : service
    );
    // A new questionnaire must not stay without its service.
    if (isNew) save(next);
    else change(next);
  };

  return (
    <>
      {draft.errors.services && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {t(draft.errors.services)}
        </p>
      )}
      {services.length === 0 && (
        <p className="mb-4 text-sm text-gray-700">
          {t("Noch keine Leistung. Fangen Sie mit einer mitgelieferten an.")}
        </p>
      )}
      <ul className="space-y-3">
        {services.map((service, index) => {
          const { key, name } = service;
          const isOpen = key === openKey;
          const nameId = `service-${key}`;
          const errors = Object.fromEntries(
            Object.entries(errorsOf(draft.errors, key)).map(([field, text]) => [
              field,
              t(text),
            ])
          );
          return (
            <li
              key={key}
              className="rounded-xl border border-gray-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                  <FormIcon
                    name={service.icon}
                    className={`h-7 w-7 shrink-0 ${
                      service.isOn ? "text-cyan-800" : "text-gray-400"
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      id={nameId}
                      className="flex flex-wrap items-center gap-2 font-medium text-gray-900"
                    >
                      <span className="break-words">
                        {name || t("Ohne Namen")}
                      </span>
                      {service.isDraft && (
                        <StatusBadge tone="warning">
                          {t("Bitte prüfen")}
                        </StatusBadge>
                      )}
                    </p>
                    {!isOpen && service.description && (
                      <p className="break-words text-sm text-gray-600">
                        {service.description}
                      </p>
                    )}
                    {Object.values(errors).length > 0 && !isOpen && (
                      <p className="text-sm text-red-700">
                        {Object.values(errors)[0]}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => change(moved(services, key, -1))}
                    className={buttonClasses("quiet", "px-2.5")}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">{t(`${name} nach oben`)}</span>
                  </button>
                  <button
                    type="button"
                    disabled={index === services.length - 1}
                    onClick={() => change(moved(services, key, 1))}
                    className={buttonClasses("quiet", "px-2.5")}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">{t(`${name} nach unten`)}</span>
                  </button>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenKey(isOpen ? null : key)}
                    className={buttonClasses("quiet")}
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                    {t(isOpen ? "Zuklappen" : "Ändern")}
                  </button>
                  <Switch
                    on={service.isOn}
                    labelledBy={nameId}
                    onChange={(next) => edit(key, { isOn: next })}
                  />
                </div>
              </div>
              {isOpen && (
                <div className="mt-4">
                  <ServiceForm
                    service={service}
                    isStored={stored.some((old) => old.key === key)}
                    errors={errors}
                    onChange={(part) => edit(key, part)}
                    onLink={(formId, isNew) => link(key, formId, isNew)}
                    onRemove={() =>
                      change(services.filter((other) => other.key !== key))
                    }
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {services.length < SERVICE_LIMITS.services && (
        <>
          {ready.length > 0 && (
            <section aria-label={t("Schon vorbereitet")} className="mt-5">
              <h3 className="text-sm font-semibold text-gray-900">
                {t("Schon vorbereitet")}
              </h3>
              <p className="text-sm text-gray-600">
                {t(
                  "Mit Fragebogen, Schritten und allem, was dafür gebraucht wird. Anklicken, prüfen, einschalten."
                )}
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {ready.map(({ key, choice, name, icon }) => (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => add(choice)}
                      className={buttonClasses("secondary")}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <FormIcon name={icon} className="h-5 w-5 text-cyan-800" />
                      {t(name)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Pick
            label={t("Neue Leistung")}
            className="mt-4"
            value=""
            empty={t("Neue Leistung …")}
            options={newServiceChoices(services, t)}
            onChange={add}
          />
        </>
      )}
      <SaveRow {...draft.row} onSave={() => save()} />
      {isOn("questionnaires") && <CombinedForm services={stored} />}
    </>
  );
};

export default ServicesEditor;
