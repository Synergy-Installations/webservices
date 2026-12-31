"use client";

import { useAddStepMutation } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { Loader2 } from "lucide-react";
import { Types } from "mongoose";
import { useId, useState } from "react";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Name and, if wanted, a short note: a new step at the end of the list. */
export const AddStepForm = ({
  submitId,
  order,
  primary,
  onClose,
}: {
  submitId: string;
  order: number;
  /** false while the page already has its one primary button. */
  primary: boolean;
  onClose: () => void;
}) => {
  const t = useT();
  const id = useId();
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [addStep, { isLoading }] = useAddStepMutation();

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading || !title.trim()) return;
    setFailed(false);
    const result = await addStep({
      submitId: new Types.ObjectId(submitId),
      order,
      title: title.trim(),
      description: {} as any,
      status: {
        message: note.trim(),
        code: "default_status",
        color: "CornflowerBlue",
      },
    } as any);
    if (result && "error" in result) setFailed(true);
    else onClose();
  };

  return (
    <form
      onSubmit={create}
      aria-labelledby={`${id}-heading`}
      className="mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <h3
        id={`${id}-heading`}
        className="text-base font-semibold text-gray-900"
      >
        {t("Neuer Schritt")}
      </h3>
      <label
        htmlFor={`${id}-title`}
        className="mb-1 mt-3 block text-sm font-medium text-gray-900"
      >
        {t("Wie heißt der Schritt?")}
      </label>
      <input
        id={`${id}-title`}
        className={inputClasses}
        placeholder={t("z. B. Gerüst aufstellen")}
        required
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <label
        htmlFor={`${id}-note`}
        className="mb-1 mt-3 block text-sm font-medium text-gray-900"
      >
        {t("Kurzer Hinweis")}{" "}
        <span className="font-normal">{t("(freiwillig)")}</span>
      </label>
      <input
        id={`${id}-note`}
        className={inputClasses}
        placeholder={t("z. B. Wartet auf die Zusage")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {failed && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {t(
            "Der Schritt konnte nicht angelegt werden. Bitte noch einmal versuchen."
          )}
        </p>
      )}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isLoading || !title.trim()}
          className={buttonClasses(primary ? "primary" : "secondary")}
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Schritt anlegen")}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("quiet")}
        >
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
};

export default AddStepForm;
