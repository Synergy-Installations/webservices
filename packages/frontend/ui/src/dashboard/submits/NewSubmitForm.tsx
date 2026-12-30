"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { useAddManualSubmitMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import {
  firstManualSubmitError,
  MANUAL_SERVICE_OPTIONS,
  MANUAL_SOURCE_LABELS,
  MANUAL_SUBMIT_LIMITS,
  MANUAL_SUBMIT_SOURCES,
  ManualSubmitErrors,
  ManualSubmitField,
  ManualSubmitSource,
  parseManualSubmitInput,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { MessageDraftBox } from "./MessageDraftBox";
import { EMPTY_FORM, NewSubmitFormState } from "./messageDraftForm";
import {
  manualSubmitErrorText,
  manualSubmitFieldErrors,
  newSubmitStepsHint,
} from "./manualSubmitDisplay";

export interface NewSubmitFormProps {
  /** The empty questionnaire of the funnel, stored with the Anfrage. */
  questionnaire: Record<string, unknown>;
  onClose: () => void;
}

const fieldClassName =
  "w-full rounded-lg border border-synergy-light-grey bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-synergy-light-blue focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30";

const FieldError = ({ text }: { text?: string }) =>
  text ? <span className="text-xs text-red-600">{text}</span> : null;

/**
 * „Neue Anfrage“ in the overview: an Anfrage that came by WhatsApp, e-mail,
 * phone or in person, typed in or read out of a pasted message. Needs a name
 * or a project name; everything else is optional. Afterwards the steps of
 * the new Anfrage open: those that fit the chosen services, else the
 * templates to choose from.
 */
export const NewSubmitForm = ({
  questionnaire,
  onClose,
}: NewSubmitFormProps) => {
  const router = useRouter();
  const canPasteMessage = useFeatures().isOn("messagePasteDraft");
  const [addManualSubmit, { isLoading }] = useAddManualSubmitMutation();
  const [form, setForm] = useState<NewSubmitFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<ManualSubmitErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Created, but the invitation did not go out: say so before leaving.
  const [created, setCreated] = useState<{
    id: string;
    message: string;
  } | null>(null);

  // A corrected field loses its error at once; the rest wait for „Anlegen“.
  const set = <K extends keyof NewSubmitFormState>(
    key: K,
    value: NewSubmitFormState[K]
  ) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setFormError(null);
    setErrors((previous) => {
      const next = { ...previous };
      delete next[key as ManualSubmitField];
      if (key === "firstName" || key === "lastName" || key === "title") {
        delete next.name;
      }
      if (key === "inviteCustomer") delete next.email;
      return next;
    });
  };
  const toggleService = (service: string) =>
    set(
      "services",
      form.services.includes(service)
        ? form.services.filter((entry) => entry !== service)
        : [...form.services, service]
    );
  const hasEmail = form.email.trim() !== "";
  const openSteps = (id: string) =>
    router.push(`/dashboard/submits/${id}/steps`);

  const submit = async () => {
    if (isLoading) return;
    const body = {
      ...form,
      inviteCustomer: form.inviteCustomer && hasEmail,
      data: questionnaire,
    };
    const checked = parseManualSubmitInput(body);
    if ("errors" in checked) {
      setErrors(checked.errors);
      // Also next to the button: the field may be out of sight.
      setFormError(firstManualSubmitError(checked.errors));
      return;
    }
    setErrors({});
    setFormError(null);

    const result = await addManualSubmit(body);
    if ("error" in result) {
      setErrors(manualSubmitFieldErrors(result.error));
      setFormError(manualSubmitErrorText(result.error));
      return;
    }
    const { _id, invitation } = result.data.data;
    if (invitation && !invitation.mailSent) {
      setCreated({ id: _id, message: invitation.message });
      return;
    }
    openSteps(_id);
  };

  if (created) {
    return (
      <div
        role="status"
        className="flex flex-col gap-3 rounded-2xl border border-synergy-light-grey bg-white p-4 shadow-sm"
      >
        <p className="text-sm font-semibold text-gray-900">
          Die Anfrage ist angelegt.
        </p>
        <p className="text-sm text-amber-700">{created.message}</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => openSteps(created.id)}
            className="inline-flex h-10 items-center rounded-lg bg-synergy-light-blue px-4 text-sm font-semibold text-white hover:bg-synergy-light-blue/90"
          >
            Zur Anfrage
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-lg border border-synergy-light-grey bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Schließen
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      noValidate
      aria-labelledby="new-submit-title"
      className="flex flex-col gap-4 rounded-2xl border border-synergy-light-grey bg-white p-4 shadow-sm"
    >
      <div>
        <h2 id="new-submit-title" className="text-lg font-bold text-gray-900">
          Neue Anfrage
        </h2>
        <p className="text-sm text-gray-500">
          Für Anfragen per WhatsApp, E-Mail, Telefon oder persönlich. Nötig ist
          nur ein Name oder ein Projektname.
        </p>
      </div>

      {canPasteMessage && (
        <MessageDraftBox
          form={form}
          onFill={(filled) => {
            setForm(filled);
            setErrors({});
            setFormError(null);
          }}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">Vorname</span>
          <input
            type="text"
            autoFocus={!canPasteMessage}
            autoComplete="off"
            maxLength={MANUAL_SUBMIT_LIMITS.name}
            value={form.firstName}
            onChange={(event) => set("firstName", event.target.value)}
            className={fieldClassName}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">Nachname</span>
          <input
            type="text"
            autoComplete="off"
            maxLength={MANUAL_SUBMIT_LIMITS.name}
            value={form.lastName}
            onChange={(event) => set("lastName", event.target.value)}
            className={fieldClassName}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          <span className="font-medium text-gray-700">
            Projektname{" "}
            <span className="font-normal text-gray-500">(optional)</span>
          </span>
          <input
            type="text"
            autoComplete="off"
            maxLength={MANUAL_SUBMIT_LIMITS.title}
            placeholder="Zum Beispiel: PV-Anlage mit Speicher"
            value={form.title}
            onChange={(event) => set("title", event.target.value)}
            className={fieldClassName}
          />
          <FieldError text={errors.title ?? errors.name} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">
            E-Mail <span className="font-normal text-gray-500">(optional)</span>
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
            Mit dieser Adresse sieht der Kunde die Anfrage, sobald er sich
            anmeldet.
          </span>
          <FieldError text={errors.email} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">Telefon</span>
          <input
            type="tel"
            autoComplete="off"
            maxLength={MANUAL_SUBMIT_LIMITS.phone}
            value={form.phone}
            onChange={(event) => set("phone", event.target.value)}
            className={fieldClassName}
          />
          <FieldError text={errors.phone} />
        </label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          <span className="font-medium text-gray-700">Adresse</span>
          <textarea
            rows={2}
            maxLength={MANUAL_SUBMIT_LIMITS.address}
            value={form.address}
            onChange={(event) => set("address", event.target.value)}
            className={fieldClassName}
          />
          <FieldError text={errors.address} />
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-gray-700">
          Leistungen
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
        <span className="text-xs text-gray-500">
          {newSubmitStepsHint(form.services)}
        </span>
        <FieldError text={errors.services} />
      </fieldset>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-gray-700">Notiz</span>
        <textarea
          rows={3}
          maxLength={MANUAL_SUBMIT_LIMITS.note}
          placeholder="Was wurde besprochen?"
          value={form.note}
          onChange={(event) => set("note", event.target.value)}
          className={fieldClassName}
        />
        <span className="text-xs text-gray-500">
          Sieht jeder, der die Anfrage öffnen darf, auch der Kunde.
        </span>
        <FieldError text={errors.note} />
      </label>

      <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-gray-700">Quelle</span>
          <select
            value={form.source}
            onChange={(event) =>
              set("source", event.target.value as ManualSubmitSource)
            }
            className={fieldClassName}
          >
            {MANUAL_SUBMIT_SOURCES.map((source) => (
              <option key={source} value={source}>
                {MANUAL_SOURCE_LABELS[source]}
              </option>
            ))}
          </select>
          <FieldError text={errors.source} />
        </label>
        <label
          className={`flex items-start gap-2 text-sm sm:mt-7 ${
            hasEmail ? "text-gray-700" : "text-gray-400"
          }`}
        >
          <input
            type="checkbox"
            disabled={!hasEmail}
            checked={form.inviteCustomer && hasEmail}
            onChange={(event) => set("inviteCustomer", event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-synergy-light-blue"
          />
          <span>
            <span className="font-medium">Kunden einladen</span>
            <span className="block text-xs text-gray-500">
              {hasEmail
                ? "Der Kunde bekommt eine E-Mail mit einem Link zur Anfrage. Ohne Häkchen geht keine E-Mail hinaus."
                : "Geht nur mit einer E-Mail-Adresse."}
            </span>
          </span>
        </label>
      </div>

      {formError && (
        <p className="text-sm text-red-600" role="alert">
          {formError}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isLoading}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-synergy-light-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-synergy-light-blue/90 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          Anlegen
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 items-center rounded-lg border border-synergy-light-grey bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
        >
          Abbrechen
        </button>
      </div>
    </form>
  );
};

export default NewSubmitForm;
