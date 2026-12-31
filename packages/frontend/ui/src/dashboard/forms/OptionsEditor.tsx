import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { meaningsOf } from "@com.synergy/frontend-backend-dashboard/forms/coreFields";
import {
  FORM_LIMITS,
  type FormOption,
  type FormQuestion,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { newOption } from "@com.synergy/frontend-backend-dashboard/forms/edit";
import {
  FORM_ICON_KEYS,
  FORM_ICONS,
} from "@com.synergy/frontend-backend-dashboard/forms/icons";
import { FormIcon } from "../../ownForms/icons";
import { ActionButton } from "../offers/fields";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

export const IconButton = ({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: typeof ArrowUp;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={buttonClasses("quiet", "px-2")}
  >
    <Icon className="h-4 w-4" aria-hidden="true" />
    <span className="sr-only">{label}</span>
  </button>
);

/** The answers one can choose from. */
export const OptionsEditor = ({
  question,
  onChange,
}: {
  question: FormQuestion;
  onChange: (options: FormOption[]) => void;
}) => {
  const t = useT();
  const { options } = question;
  const isCards = question.kind === "cards";
  const meanings = meaningsOf(question.coreField);
  // A new answer is there to be typed into.
  const fields = useRef(new Map<string, HTMLInputElement>());
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    if (!wanted.current) return;
    fields.current.get(wanted.current)?.focus();
    wanted.current = null;
  });

  const change = (key: string, patch: Partial<FormOption>) =>
    onChange(
      options.map((option) =>
        option.key === key ? { ...option, ...patch } : option
      )
    );
  const add = (after = options.length) => {
    if (options.length >= FORM_LIMITS.options) return;
    const option = newOption(options);
    wanted.current = option.key;
    onChange([...options.slice(0, after), option, ...options.slice(after)]);
  };
  const move = (index: number, by: 1 | -1) => {
    const next = [...options];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm text-gray-900">
        {t("Antworten", "Auswahl")}
      </legend>
      <ul className="flex flex-col gap-2">
        {options.map((option, index) => {
          const name = option.label.trim() || t(`Antwort ${index + 1}`);
          return (
            <li
              key={option.key}
              className="rounded-lg border border-gray-200 bg-gray-50 p-2"
            >
              <div className="flex items-center gap-1">
                <input
                  ref={(field) => {
                    if (field) fields.current.set(option.key, field);
                    else fields.current.delete(option.key);
                  }}
                  type="text"
                  aria-label={t(`Antwort ${index + 1}`)}
                  placeholder={t(`Antwort ${index + 1}`)}
                  maxLength={FORM_LIMITS.title}
                  value={option.label}
                  onChange={(event) =>
                    change(option.key, { label: event.target.value })
                  }
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing)
                      return;
                    event.preventDefault();
                    add(index + 1);
                  }}
                  className={inputClasses}
                />
                <IconButton
                  icon={ArrowUp}
                  label={t(`${name} nach oben`)}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                />
                <IconButton
                  icon={ArrowDown}
                  label={t(`${name} nach unten`)}
                  disabled={index === options.length - 1}
                  onClick={() => move(index, 1)}
                />
                <IconButton
                  icon={Trash2}
                  label={t(`${name} löschen`)}
                  onClick={() =>
                    onChange(options.filter(({ key }) => key !== option.key))
                  }
                />
              </div>
              {(isCards || meanings.length > 0) && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {isCards && (
                    <span className="flex items-center gap-2">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-cyan-800">
                        <FormIcon name={option.icon} className="h-6 w-6" />
                      </span>
                      <select
                        aria-label={t(`Bild für ${name}`)}
                        value={option.icon}
                        onChange={(event) =>
                          change(option.key, { icon: event.target.value })
                        }
                        className={inputClasses}
                      >
                        <option value="">{t("ohne Bild")}</option>
                        {FORM_ICON_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {t(FORM_ICONS[key])}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                  {isCards && (
                    <input
                      type="text"
                      aria-label={t(`Kleiner Text zu ${name}`)}
                      placeholder={t("Kleiner Text darunter (freiwillig)")}
                      maxLength={300}
                      value={option.help}
                      onChange={(event) =>
                        change(option.key, { help: event.target.value })
                      }
                      className={inputClasses}
                    />
                  )}
                  {meanings.length > 0 && (
                    <select
                      aria-label={t(`Wofür ${name} steht`)}
                      value={option.means}
                      onChange={(event) =>
                        change(option.key, { means: event.target.value })
                      }
                      className={`${inputClasses} sm:col-span-2`}
                    >
                      <option value="">
                        {t("steht für nichts Bestimmtes")}
                      </option>
                      {meanings.map(({ key, label }) => (
                        <option key={key} value={key}>
                          {t(`steht für: ${label}`)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {options.length < FORM_LIMITS.options && (
        <ActionButton
          variant="flush"
          icon={Plus}
          className="mt-2"
          onClick={() => add()}
        >
          {t("Antwort hinzufügen")}
        </ActionButton>
      )}
    </fieldset>
  );
};

export default OptionsEditor;
