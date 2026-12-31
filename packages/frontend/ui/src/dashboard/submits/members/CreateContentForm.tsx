"use client";
import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { buttonClasses, inputClasses } from "../../shared/page/classes";
import { useSubmitPage } from "../detail/useSubmitPage";
import { useT } from "../../shared/language/useT";

type Visibility = "private" | "public";

/**
 * Name of a new conversation or folder and who may see it. Both choices are
 * on the screen; the careful one is preselected.
 */
export const CreateContentForm = ({
  submitId,
  label,
  placeholder,
  create,
  onClose,
  failedText,
  className = "",
}: {
  submitId: string;
  /** „Worum geht es?“ */
  label: string;
  placeholder: string;
  /** Resolves when it is stored, rejects if not. */
  create: (content: {
    title: string;
    visibility: Visibility;
  }) => Promise<unknown>;
  onClose: () => void;
  failedText: string;
  className?: string;
}) => {
  const t = useT();
  const id = useId();
  const { isCustomer } = useSubmitPage(submitId);
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [state, setState] = useState<"open" | "saving" | "failed">("open");
  const canCreate = state !== "saving" && !!title.trim();

  const submit = async () => {
    if (!canCreate) return;
    setState("saving");
    try {
      await create({ title: title.trim(), visibility });
      onClose();
    } catch {
      // The form stays open with what was entered.
      setState("failed");
    }
  };

  const choices: { value: Visibility; name: string; hint: string }[] = [
    {
      value: "private",
      name: t("Nur ich und das Büro"),
      hint: t("Andere holen Sie später unter „Einstellungen“ dazu."),
    },
    {
      value: "public",
      name: t("Alle bei dieser Anfrage"),
      hint: t(
        isCustomer
          ? "Alle, die an Ihrer Anfrage arbeiten."
          : "Auch der Kunde und alle Subfirmen, die dabei sind."
      ),
    },
  ];

  return (
    <form
      className={`rounded-xl border border-gray-200 ${className}`}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <label
        htmlFor={id}
        className="mb-1 block text-sm font-medium text-gray-900"
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        autoFocus
        autoComplete="off"
        className={inputClasses}
        placeholder={placeholder}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-medium text-gray-900">
          {t("Wer darf das sehen?")}
        </legend>
        <div className="grid gap-2">
          {choices.map(({ value, name, hint }) => (
            <label
              key={value}
              className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border bg-white px-3 py-2 ${
                visibility === value
                  ? "border-cyan-700 ring-1 ring-cyan-700"
                  : "border-gray-300 hover:border-gray-400"
              }`}
            >
              <input
                type="radio"
                name={`${id}-visibility`}
                value={value}
                checked={visibility === value}
                onChange={() => setVisibility(value)}
                className="mt-1 h-4 w-4 shrink-0 border-gray-400 text-cyan-700 focus:ring-cyan-700"
              />
              <span className="min-w-0 text-sm">
                <span className="block font-medium text-gray-900">
                  {t(name)}
                </span>
                <span className="block text-gray-600">{t(hint)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {state === "failed" && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(`${failedText} Bitte versuchen Sie es noch einmal.`)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("quiet")}
        >
          {t("Abbrechen")}
        </button>
        <button
          type="submit"
          disabled={!canCreate}
          className={buttonClasses("primary")}
        >
          {state === "saving" && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Anlegen")}
        </button>
      </div>
    </form>
  );
};

export default CreateContentForm;
