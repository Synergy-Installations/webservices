import { useState } from "react";
import {
  firstManualSubmitError,
  type ManualSubmitErrors,
  type ManualSubmitField,
  parseManualSubmitInput,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import type { NewSubmitFormState } from "./messageDraftForm";
import { manualSubmitFieldErrors } from "./manualSubmitDisplay";

/** Values and errors of the form for an Anfrage entered by hand. */
export function useManualSubmitForm(initial: NewSubmitFormState) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<ManualSubmitErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  // A corrected field loses its error at once; the rest wait for saving.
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

  const clearErrors = () => {
    setErrors({});
    setFormError(null);
  };

  return {
    form,
    errors,
    formError,
    set,
    /** Puts in all values at once („Nachricht einfügen“). */
    fill: (values: NewSubmitFormState) => {
      setForm(values);
      clearErrors();
    },
    /** The checks of the server; shows what is wrong. */
    isValid: (body: Record<string, unknown>): boolean => {
      const checked = parseManualSubmitInput(body);
      if ("errors" in checked) {
        setErrors(checked.errors);
        // Also next to the button: the field may be out of sight.
        setFormError(firstManualSubmitError(checked.errors));
        return false;
      }
      clearErrors();
      return true;
    },
    /** What the server said about a failed save. */
    showFailure: (error: unknown, text: string) => {
      setErrors(manualSubmitFieldErrors(error));
      setFormError(text);
    },
  };
}

export type ManualSubmitForm = ReturnType<typeof useManualSubmitForm>;
