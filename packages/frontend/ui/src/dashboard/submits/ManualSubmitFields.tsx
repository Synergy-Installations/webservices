"use client";
import {
  MANUAL_SERVICE_OPTIONS,
  MANUAL_SOURCE_LABELS,
  MANUAL_SUBMIT_LIMITS,
  MANUAL_SUBMIT_SOURCES,
  ManualSubmitSource,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import type { ManualSubmitForm } from "./useManualSubmitForm";
import { useT } from "../shared/language/useT";

const fieldClassName =
  "w-full rounded-lg border border-synergy-light-grey bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-synergy-light-blue focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30";

const FieldError = ({ text }: { text?: string }) =>
  text ? <span className="text-xs text-red-600">{text}</span> : null;

/**
 * The fields of an Anfrage entered by hand: in „Neue Anfrage“ and when they
 * are changed later.
 */
export const ManualSubmitFields = ({
  fields: { form, errors, set },
  showsTitle = true,
  showsEmail = true,
  startsHere = false,
  servicesHint,
  servicesTitle,
  children,
}: {
  fields: Pick<ManualSubmitForm, "form" | "errors" | "set">;
  showsTitle?: boolean;
  showsEmail?: boolean;
  /** The cursor starts in the first field. */
  startsHere?: boolean;
  servicesHint?: string;
  /** Instead of „Leistungen“. Null: not asked, there are no such parts. */
  servicesTitle?: string | null;
  /** Beside „Quelle“. */
  children?: React.ReactNode;
}) => {
  const t = useT();
  const toggleService = (service: string) =>
    set(
      "services",
      form.services.includes(service)
        ? form.services.filter((entry) => entry !== service)
        : [...form.services, service]
    );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">{t("Vorname")}</span>
          <input
            type="text"
            autoFocus={startsHere}
            autoComplete="off"
            maxLength={MANUAL_SUBMIT_LIMITS.name}
            value={form.firstName}
            onChange={(event) => set("firstName", event.target.value)}
            className={fieldClassName}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">{t("Nachname")}</span>
          <input
            type="text"
            autoComplete="off"
            maxLength={MANUAL_SUBMIT_LIMITS.name}
            value={form.lastName}
            onChange={(event) => set("lastName", event.target.value)}
            className={fieldClassName}
          />
        </label>
        {showsTitle && (
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span className="font-medium text-gray-700">
              {t("Projektname")}{" "}
              <span className="font-normal text-gray-500">
                {t("(optional)")}
              </span>
            </span>
            <input
              type="text"
              autoComplete="off"
              maxLength={MANUAL_SUBMIT_LIMITS.title}
              placeholder={t("Zum Beispiel: PV-Anlage mit Speicher")}
              value={form.title}
              onChange={(event) => set("title", event.target.value)}
              className={fieldClassName}
            />
            <FieldError text={t(errors.title ?? errors.name)} />
          </label>
        )}
        {!showsTitle && errors.name && (
          <p className="sm:col-span-2">
            <FieldError text={t(errors.name)} />
          </p>
        )}
        {showsEmail && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-gray-700">
              {t("E-Mail")}{" "}
              <span className="font-normal text-gray-500">
                {t("(optional)")}
              </span>
            </span>
            <input
              type="email"
              autoComplete="off"
              maxLength={MANUAL_SUBMIT_LIMITS.email}
              value={form.email}
              onChange={(event) => set("email", event.target.value)}
              className={fieldClassName}
            />
            <span className="text-xs text-gray-500">
              {t(
                "Mit dieser Adresse sieht der Kunde die Anfrage, sobald er sich anmeldet."
              )}
            </span>
            <FieldError text={t(errors.email)} />
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">{t("Telefon")}</span>
          <input
            type="tel"
            autoComplete="off"
            maxLength={MANUAL_SUBMIT_LIMITS.phone}
            value={form.phone}
            onChange={(event) => set("phone", event.target.value)}
            className={fieldClassName}
          />
          <FieldError text={t(errors.phone)} />
        </label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          <span className="font-medium text-gray-700">{t("Adresse")}</span>
          <textarea
            rows={2}
            maxLength={MANUAL_SUBMIT_LIMITS.address}
            value={form.address}
            onChange={(event) => set("address", event.target.value)}
            className={fieldClassName}
          />
          <FieldError text={t(errors.address)} />
        </label>
      </div>

      <fieldset
        hidden={servicesTitle === null}
        className={servicesTitle === null ? "hidden" : "flex flex-col gap-2"}
      >
        <legend className="mb-1 text-sm font-medium text-gray-700">
          {servicesTitle ?? t("Leistungen")}
        </legend>
        <div className="flex flex-wrap gap-2">
          {MANUAL_SERVICE_OPTIONS.map((service) => {
            const checked = form.services.includes(service);
            return (
              <label
                key={service}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
                  checked
                    ? "border-synergy-light-blue bg-synergy-light-blue/10 text-gray-900"
                    : "border-synergy-light-grey text-gray-700 hover:bg-gray-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleService(service)}
                  className="h-4 w-4 accent-synergy-light-blue"
                />
                {service}
              </label>
            );
          })}
        </div>
        {servicesHint && (
          <span className="text-xs text-gray-500">{servicesHint}</span>
        )}
        <FieldError text={t(errors.services)} />
      </fieldset>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-gray-700">{t("Notiz")}</span>
        <textarea
          rows={3}
          maxLength={MANUAL_SUBMIT_LIMITS.note}
          placeholder={t("Was wurde besprochen?")}
          value={form.note}
          onChange={(event) => set("note", event.target.value)}
          className={fieldClassName}
        />
        <span className="text-xs text-gray-500">
          {t("Sieht jeder, der die Anfrage öffnen darf, auch der Kunde.")}
        </span>
        <FieldError text={t(errors.note)} />
      </label>

      <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">{t("Quelle")}</span>
          <select
            value={form.source}
            onChange={(event) =>
              set("source", event.target.value as ManualSubmitSource)
            }
            className={fieldClassName}
          >
            {MANUAL_SUBMIT_SOURCES.map((source) => (
              <option key={source} value={source}>
                {t(MANUAL_SOURCE_LABELS[source])}
              </option>
            ))}
          </select>
          <FieldError text={t(errors.source)} />
        </label>
        {children}
      </div>
    </>
  );
};

export default ManualSubmitFields;
