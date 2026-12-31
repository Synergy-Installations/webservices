"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  isSameEmail,
  manualFormValues,
} from "@com.synergy/frontend-backend-dashboard/manualEdit";
import {
  MANUAL_SUBMIT_SOURCES,
  manualEntryOf,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useUpdateManualSubmitMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { buttonClasses } from "../../shared/page/classes";
import { ManualSubmitFields } from "../ManualSubmitFields";
import { emailChangeText, manualSaveErrorText } from "../manualSubmitDisplay";
import { useManualSubmitForm } from "../useManualSubmitForm";
import { useT } from "../../shared/language/useT";

/**
 * „Aufgenommen vom Büro“ while it is edited. Another e-mail address means
 * another customer: only for admins, and they are asked first.
 */
export const ManualEntryForm = ({
  submitId,
  submit,
  onClose,
  onSaved,
}: {
  submitId: string;
  submit: any;
  onClose: () => void;
  /** With a note if there is more to say than „Gespeichert“. */
  onSaved: (note?: string) => void;
}) => {
  const t = useT();
  const { isAdmin } = useAccess();
  const [save, { isLoading }] = useUpdateManualSubmitMutation();
  // As it was on opening: this is what the question is about.
  const [oldEmail] = useState<string>(submit.emailAddress ?? "");
  const manual = manualEntryOf(submit);
  const fields = useManualSubmitForm({
    ...manualFormValues(submit),
    title: submit.title ?? "",
    email: oldEmail,
    services: [...(manual?.services ?? [])],
    note: manual?.note ?? "",
    source: manual?.source ?? MANUAL_SUBMIT_SOURCES[0],
    inviteCustomer: false,
  });
  const { form, formError } = fields;
  const [isAsking, setIsAsking] = useState(false);
  const changesCustomer = isAdmin && !isSameEmail(form.email, oldEmail);

  const submitForm = async () => {
    if (isLoading) return;
    const { title, inviteCustomer, email, ...rest } = form;
    if (!fields.isValid({ ...rest, title, ...(isAdmin ? { email } : {}) })) {
      setIsAsking(false);
      return;
    }
    if (changesCustomer && !isAsking) {
      setIsAsking(true);
      return;
    }
    const result = await save({
      submitId,
      ...rest,
      ...(changesCustomer ? { email, previousEmail: oldEmail } : {}),
    });
    setIsAsking(false);
    if ("error" in result) {
      fields.showFailure(result.error, manualSaveErrorText(result.error));
      return;
    }
    onSaved(
      t(
        result.data?.data.oldCustomerStays
          ? `${oldEmail} arbeitet hier mit und bleibt deshalb dabei. Entfernen können Sie die Person unter „Personen“.`
          : undefined
      )
    );
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submitForm();
      }}
      className="flex flex-col gap-4"
    >
      <ManualSubmitFields
        fields={{
          ...fields,
          set: (key, value) => {
            setIsAsking(false);
            fields.set(key, value);
          },
        }}
        startsHere
        showsTitle={false}
        showsEmail={isAdmin}
      />
      {formError && (
        <p role="alert" className="text-sm text-red-700">
          {t(formError)}
        </p>
      )}
      {isAsking && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 [overflow-wrap:anywhere]"
        >
          <p className="font-semibold">
            {t(emailChangeText(oldEmail, form.email))}
          </p>
          <p className="mt-1">
            {t(
              "Es geht keine E-Mail hinaus. Einladen können Sie unter „Personen“."
            )}
          </p>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("quiet")}
        >
          {t("Abbrechen")}
        </button>
        <button
          type="submit"
          disabled={isLoading}
          className={buttonClasses("primary")}
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t(isAsking ? "Ja, Adresse ändern" : "Speichern")}
        </button>
      </div>
    </form>
  );
};

export default ManualEntryForm;
