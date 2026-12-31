"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { clsx } from "clsx";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import {
  contactProblem,
  type PvContact,
} from "@com.synergy/frontend-backend-dashboard/pvContact";
import { checkboxClass, inputClass, Notice, primaryButton } from "./fields";

export interface ContactFormValue extends PvContact {
  consent: boolean;
  /** Invisible to people; whoever fills it in is a machine. */
  /** A field people do not see; only programs fill it in. */
  extraNote: string;
}

export const EMPTY_CONTACT: ContactFormValue = {
  name: "",
  email: "",
  phone: "",
  address: "",
  message: "",
  consent: false,
  extraNote: "",
};

const Field = ({
  label,
  optional,
  hint,
  children,
}: {
  label: string;
  optional?: string;
  hint?: string;
  children: (id: string, hintId: string | undefined) => ReactNode;
}) => {
  const id = useId();
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-semibold text-synergy-dark-grey"
      >
        {label}
        {optional && (
          <span className="font-normal text-synergy-dark-grey/75">
            {" "}
            ({optional})
          </span>
        )}
      </label>
      {children(id, hint ? `${id}-hint` : undefined)}
      {hint && (
        <p
          id={`${id}-hint`}
          className="mt-1.5 text-sm text-synergy-dark-grey/75"
        >
          {hint}
        </p>
      )}
    </div>
  );
};

export const ContactStep = ({
  value,
  onChange,
  onSend,
  texts = "LandingPage.PvConfigurator",
  isCompact = false,
}: {
  value: ContactFormValue;
  onChange: (value: ContactFormValue) => void;
  /** Rejects when the Anfrage could not be sent. */
  onSend: (value: ContactFormValue) => Promise<void>;
  /** Section of the messages with the texts under `contact`. */
  texts?: string;
  /**
   * For the chat: one narrow column, and first the message, which is already
   * filled in and has to be there.
   */
  isCompact?: boolean;
}) => {
  const t = useTranslations(texts);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (sending) return;
    const missing =
      (isCompact && !value.message.trim() ? "message" : null) ??
      contactProblem(value) ??
      (value.consent ? null : "consent");
    setProblem(missing);
    if (missing) return;
    setSending(true);
    try {
      await onSend(value);
    } catch {
      setProblem("send");
      setSending(false);
    }
  };

  const text = (
    key: "name" | "email" | "phone" | "address",
    type: string,
    autoComplete: string,
    optional = false
  ) => (
    <Field
      label={t(`contact.${key}`)}
      optional={optional ? t("contact.optional") : undefined}
    >
      {(id) => (
        <input
          id={id}
          type={type}
          autoComplete={autoComplete}
          maxLength={200}
          required={!optional}
          aria-invalid={problem === key}
          placeholder={
            key === "address" ? t("contact.addressPlaceholder") : undefined
          }
          value={value[key]}
          onChange={(event) =>
            onChange({ ...value, [key]: event.target.value })
          }
          className={inputClass}
        />
      )}
    </Field>
  );

  const message = (
    <Field
      label={t("contact.message")}
      optional={isCompact ? undefined : t("contact.optional")}
      hint={t("contact.messageHint")}
    >
      {(id, hintId) => (
        <textarea
          id={id}
          rows={isCompact ? 5 : 4}
          maxLength={2000}
          required={isCompact}
          aria-invalid={problem === "message"}
          aria-describedby={hintId}
          value={value.message}
          onChange={(event) =>
            onChange({ ...value, message: event.target.value })
          }
          className={inputClass}
        />
      )}
    </Field>
  );

  return (
    <form
      noValidate
      onSubmit={send}
      className={isCompact ? "relative space-y-4" : "mt-8 space-y-5"}
    >
      {isCompact && message}
      <div
        className={
          isCompact
            ? "space-y-4"
            : "grid gap-5 sm:grid-cols-[repeat(2,minmax(0,1fr))]"
        }
      >
        {text("name", "text", "name")}
        {text("email", "email", "email")}
        {text("phone", "tel", "tel")}
        {text(
          "address",
          "text",
          isCompact ? "address-level2" : "street-address",
          true
        )}
      </div>
      {!isCompact && message}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <input
          type="text"
          name="extra-note"
          tabIndex={-1}
          autoComplete="off"
          value={value.extraNote}
          onChange={(event) =>
            onChange({ ...value, extraNote: event.target.value })
          }
        />
      </div>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-synergy-dark-grey">
        <input
          type="checkbox"
          checked={value.consent}
          aria-invalid={problem === "consent"}
          onChange={(event) =>
            onChange({ ...value, consent: event.target.checked })
          }
          className={clsx(checkboxClass, "mt-0.5 h-5 w-5")}
        />
        <span>
          {t.rich("contact.consent", {
            link: (chunks) => (
              <Link
                href="/datenschutz"
                target="_blank"
                className="font-semibold underline decoration-synergy-light-blue decoration-2 underline-offset-2"
              >
                {chunks}
              </Link>
            ),
          })}
        </span>
      </label>
      {problem && <Notice>{t(`contact.errors.${problem}`)}</Notice>}
      <button
        type="submit"
        disabled={sending}
        className={clsx(primaryButton, "w-full", !isCompact && "sm:w-auto")}
      >
        {t(sending ? "contact.sending" : "contact.send")}
      </button>
    </form>
  );
};
