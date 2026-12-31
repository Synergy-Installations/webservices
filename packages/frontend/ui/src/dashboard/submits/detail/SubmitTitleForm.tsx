"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useUpdateSubmitMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { buttonClasses, inputClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/** „Titel ändern“, in the place of the title. Escape cancels. */
export const SubmitTitleForm = ({
  submitId,
  title,
  onClose,
}: {
  submitId: string;
  title: string;
  onClose: () => void;
}) => {
  const t = useT();
  const [value, setValue] = useState(title);
  const [updateSubmit, { isLoading, isError }] = useUpdateSubmitMutation();

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await updateSubmit({ _id: submitId, title: value.trim() });
    if (!("error" in result)) onClose();
  };

  return (
    <form onSubmit={save} className="max-w-2xl">
      <label
        htmlFor="submit-title"
        className="mb-1 block text-sm font-medium text-gray-700"
      >
        {t("Titel des Projekts")}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="submit-title"
          type="text"
          autoFocus
          maxLength={300}
          value={value}
          placeholder={t("z. B. PV-Anlage mit Speicher")}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && onClose()}
          className={`${inputClasses} sm:w-auto sm:flex-1`}
        />
        <button
          type="submit"
          disabled={isLoading}
          className={buttonClasses("primary")}
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Speichern")}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
      </div>
      {isError && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(
            "Der Titel konnte nicht gespeichert werden. Bitte noch einmal versuchen."
          )}
        </p>
      )}
    </form>
  );
};

export default SubmitTitleForm;
