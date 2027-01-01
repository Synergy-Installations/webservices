"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { useAddManualSubmitMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { FormIcon } from "../../ownForms/icons";
import { useServices } from "../services/useServices";
import { MessageDraftBox } from "./MessageDraftBox";
import { EMPTY_FORM } from "./messageDraftForm";
import { ManualSubmitFields } from "./ManualSubmitFields";
import { useManualSubmitForm } from "./useManualSubmitForm";
import {
  manualSubmitErrorText,
  newSubmitStepsHint,
} from "./manualSubmitDisplay";
import { useT } from "../shared/language/useT";

export interface NewSubmitFormProps {
  /** The empty questionnaire of the funnel, stored with the Anfrage. */
  questionnaire: Record<string, unknown>;
  onClose: () => void;
}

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
  const t = useT();
  const router = useRouter();
  const canPasteMessage = useFeatures().isOn("messagePasteDraft");
  const [addManualSubmit, { isLoading }] = useAddManualSubmitMutation();
  const fields = useManualSubmitForm(EMPTY_FORM);
  const { form, formError, set } = fields;
  // Created, but the invitation did not go out: say so before leaving.
  const [created, setCreated] = useState<{
    id: string;
    message: string;
  } | null>(null);

  // „Leistungen“: what it is about. The parts are only for Photovoltaik.
  const services = useServices().filter(({ isOn }) => isOn);
  const [serviceKeys, setServiceKeys] = useState<string[]>([]);
  const asksForParts =
    !services.length ||
    services.some(
      ({ key, origin }) => origin === "pv" && serviceKeys.includes(key)
    );

  const hasEmail = form.email.trim() !== "";
  const openSteps = (id: string) =>
    router.push(`/dashboard/submits/${id}/steps`);

  const submit = async () => {
    if (isLoading) return;
    const body = {
      ...form,
      ...(asksForParts ? {} : { services: [] }),
      ...(serviceKeys.length ? { serviceKeys } : {}),
      inviteCustomer: form.inviteCustomer && hasEmail,
      data: questionnaire,
    };
    if (!fields.isValid(body)) return;

    const result = await addManualSubmit(body);
    if ("error" in result) {
      fields.showFailure(result.error, manualSubmitErrorText(result.error));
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
          {t("Die Anfrage ist angelegt.")}
        </p>
        <p className="text-sm text-amber-700">{t(created.message)}</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => openSteps(created.id)}
            className="inline-flex h-10 items-center rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-800"
          >
            {t("Zur Anfrage")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-lg border border-synergy-light-grey bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {t("Schließen")}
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
          {t("Neue Anfrage")}
        </h2>
        <p className="text-sm text-gray-500">
          {t(
            "Für Anfragen per WhatsApp, E-Mail, Telefon oder persönlich. Nötig ist nur ein Name oder ein Projektname."
          )}
        </p>
      </div>

      {canPasteMessage && <MessageDraftBox form={form} onFill={fields.fill} />}

      {services.length > 0 && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-gray-700">
            {t("Worum geht es?")}
          </legend>
          <div className="flex flex-wrap gap-2">
            {services.map(({ key, name, icon }) => (
              <label
                key={key}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-synergy-light-grey px-3 text-sm text-gray-900 has-[:checked]:border-synergy-light-blue has-[:checked]:bg-synergy-light-blue/10"
              >
                <input
                  type="checkbox"
                  checked={serviceKeys.includes(key)}
                  onChange={({ target }) =>
                    setServiceKeys(
                      target.checked
                        ? [...serviceKeys, key]
                        : serviceKeys.filter((other) => other !== key)
                    )
                  }
                  className="h-4 w-4 accent-synergy-light-blue"
                />
                <FormIcon name={icon} className="h-5 w-5 text-cyan-800" />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <ManualSubmitFields
        fields={fields}
        startsHere={!canPasteMessage && !services.length}
        servicesTitle={
          asksForParts
            ? services.length
              ? "Teile der PV-Anlage"
              : "Leistungen"
            : null
        }
        servicesHint={
          services.length ? undefined : t(newSubmitStepsHint(form.services))
        }
      >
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
            <span className="font-medium">{t("Kunden einladen")}</span>
            <span className="block text-xs text-gray-500">
              {t(
                hasEmail
                  ? "Der Kunde bekommt eine E-Mail mit einem Link zur Anfrage. Ohne Häkchen geht keine E-Mail hinaus."
                  : "Geht nur mit einer E-Mail-Adresse."
              )}
            </span>
          </span>
        </label>
      </ManualSubmitFields>

      {formError && (
        <p className="text-sm text-red-600" role="alert">
          {t(formError)}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isLoading}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-cyan-800 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Anlegen")}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 items-center rounded-lg border border-synergy-light-grey bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
        >
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
};

export default NewSubmitForm;
