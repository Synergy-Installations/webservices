"use client";

import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { Check, Copy, Loader2, LucideIcon, MoreHorizontal } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  buttonClasses,
  ButtonVariant,
  focusRing,
  inputClasses,
} from "../shared/page/classes";
import { onEscape, useQuestionFocus } from "../shared/page/useQuestionFocus";
import { useT } from "../shared/language/useT";

/** Parts of the forms of „Angebote“ and „Partner & Preise“. */

interface FieldFrame {
  label: string;
  /** For rows of a table, where the head says it already. */
  hideLabel?: boolean;
  error?: string;
  help?: string;
  className?: string;
}

const describedBy = (id: string, { error, help }: FieldFrame) =>
  error || help ? `${id}-text` : undefined;

const Frame = ({
  id,
  label,
  hideLabel,
  error,
  help,
  className = "",
  children,
}: FieldFrame & { id: string; children: React.ReactNode }) => (
  <div className={`min-w-0 text-sm text-gray-900 ${className}`}>
    <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block"}>
      {label}
    </label>
    {children}
    {(error || help) && (
      <p
        id={`${id}-text`}
        className={`mt-1 ${error ? "text-red-700" : "text-gray-600"}`}
      >
        {error || help}
      </p>
    )}
  </div>
);

export const TextField = ({
  value,
  onChange,
  type = "text",
  numeric = false,
  unit,
  rows,
  placeholder,
  maxLength,
  disabled,
  autoFocus,
  ...frame
}: FieldFrame & {
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email" | "tel" | "date" | "search";
  /** A number: right-aligned, with the number keys on a phone. */
  numeric?: boolean;
  unit?: string;
  /** More than one line. */
  rows?: number;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  autoFocus?: boolean;
}) => {
  const id = useId();
  const shared = {
    id,
    value,
    placeholder,
    maxLength,
    disabled,
    autoFocus,
    "aria-invalid": !!frame.error,
    "aria-describedby": describedBy(id, frame),
    className: `${inputClasses} disabled:bg-gray-100 ${numeric ? "text-right" : ""} ${frame.error ? "!border-red-600" : ""}`,
  };
  return (
    <Frame id={id} {...frame}>
      {rows ? (
        <textarea
          {...shared}
          rows={rows}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <span className="flex items-center gap-2">
          <input
            {...shared}
            type={type}
            autoComplete="off"
            inputMode={numeric ? "decimal" : undefined}
            onChange={(event) => onChange(event.target.value)}
          />
          {unit && (
            <span className="shrink-0 whitespace-nowrap text-gray-600">
              {unit}
            </span>
          )}
        </span>
      )}
    </Frame>
  );
};

export const SelectField = ({
  value,
  options,
  empty,
  onChange,
  disabled,
  ...frame
}: FieldFrame & {
  value: string;
  options: Record<string, string>;
  /** Entry for „nothing chosen“. */
  empty?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) => {
  const id = useId();
  return (
    <Frame id={id} {...frame}>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-invalid={!!frame.error}
        aria-describedby={describedBy(id, frame)}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClasses} ${frame.error ? "!border-red-600" : ""}`}
      >
        {empty !== undefined && <option value="">{empty}</option>}
        {Object.entries(options).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </Frame>
  );
};

export const CheckField = ({
  label,
  help,
  error,
  checked,
  disabled,
  onChange,
}: {
  label: React.ReactNode;
  help?: string;
  error?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2.5 text-sm text-gray-900">
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-invalid={!!error}
      onChange={(event) => onChange(event.target.checked)}
      className={`mt-0.5 h-5 w-5 shrink-0 rounded border-gray-400 accent-cyan-700 ${focusRing}`}
    />
    <span className="min-w-0 break-words">
      {label}
      {(error || help) && (
        <span className={`block ${error ? "text-red-700" : "text-gray-600"}`}>
          {error || help}
        </span>
      )}
    </span>
  </label>
);

/** A few choices next to each other; one is always on. */
export const Choice = <K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<K, string>;
  value: K;
  onChange: (value: K) => void;
}) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {(Object.keys(options) as K[]).map((key) => (
      <button
        key={key}
        type="button"
        aria-pressed={value === key}
        onClick={() => onChange(key)}
        className={`min-h-[44px] rounded-full border px-4 text-sm font-medium ${focusRing} ${
          value === key
            ? "border-cyan-700 bg-cyan-700 text-white"
            : "border-gray-300 bg-white text-gray-800 hover:border-gray-400"
        }`}
      >
        {options[key]}
      </button>
    ))}
  </div>
);

export const ActionButton = ({
  variant = "secondary",
  icon: Icon,
  isBusy = false,
  disabled = false,
  className = "",
  tourPlace,
  onClick,
  children,
}: {
  variant?: ButtonVariant;
  icon?: LucideIcon;
  isBusy?: boolean;
  disabled?: boolean;
  className?: string;
  /** Its name for the „Rundgang“. */
  tourPlace?: string;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled || isBusy}
    data-tour={tourPlace}
    className={buttonClasses(variant, className)}
  >
    {isBusy ? (
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
    ) : (
      Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
    )}
    {children}
  </button>
);

/** A question right where the button was, instead of a window. */
export const Question = ({
  children,
  confirm,
  variant = "primary",
  isBusy = false,
  onConfirm,
  onCancel,
}: {
  children: React.ReactNode;
  confirm: string;
  variant?: ButtonVariant;
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const element = useQuestionFocus<HTMLDivElement>();
  const id = useId();
  return (
    <div
      ref={element}
      role="group"
      tabIndex={-1}
      aria-labelledby={id}
      onKeyDown={onEscape(() => isBusy || onCancel())}
      className="rounded-lg bg-gray-50 p-3 text-sm text-gray-900 focus:outline-none sm:p-4"
    >
      <div id={id}>{children}</div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <ActionButton variant={variant} isBusy={isBusy} onClick={onConfirm}>
          {confirm}
        </ActionButton>
        <ActionButton disabled={isBusy} onClick={onCancel}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

export interface MenuAction {
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
  isDanger?: boolean;
}

/** „Mehr“: the rare actions. */
export const MoreMenu = ({
  about,
  actions,
  disabled = false,
}: {
  /** For screen readers: what the menu belongs to. */
  about: string;
  actions: (MenuAction | false)[];
  disabled?: boolean;
}) => {
  const t = useT();
  const shown = actions.filter((action): action is MenuAction => !!action);
  if (!shown.length) return null;
  return (
    <Menu>
      <MenuButton disabled={disabled} className={buttonClasses("quiet")}>
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
        {t("Mehr")}
        {/* A name somebody typed does not go through `t`. */}
        <span className="sr-only">
          {" "}
          {t("zu")} {about}
        </span>
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        className="z-50 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
      >
        {shown.map(({ label, onClick, icon: Icon, isDanger }) => (
          <MenuItem key={label}>
            <button
              type="button"
              onClick={onClick}
              className={`flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                isDanger
                  ? "text-red-700 data-[focus]:bg-red-50"
                  : "text-gray-800 data-[focus]:bg-gray-100"
              }`}
            >
              {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
              {label}
            </button>
          </MenuItem>
        ))}
      </MenuItems>
    </Menu>
  );
};

export const ProblemText = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) =>
  children ? (
    <p role="alert" className={`text-sm text-red-700 ${className}`}>
      {children}
    </p>
  ) : null;

/** Something worth a look, no mistake. */
export const Hint = ({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) => (
  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-900">
    {title && <p className="mb-1 font-semibold">{title}</p>}
    {children}
  </div>
);

/** Data that is not there yet, or did not come. */
export const QueryState = ({
  query,
  failed,
}: {
  query: { isError: boolean; isFetching: boolean; refetch: () => unknown };
  /** „Die Partner konnten nicht geladen werden.“ */
  failed: string;
}) => {
  const t = useT();
  return query.isError && !query.isFetching ? (
    <div role="alert" className="text-sm text-gray-900">
      <p className="mb-3">{failed}</p>
      <ActionButton onClick={() => query.refetch()}>
        {t("Noch einmal versuchen")}
      </ActionButton>
    </div>
  ) : (
    <p role="status" className="text-sm text-gray-600">
      {t("Wird geladen…")}
    </p>
  );
};

export const CopyButton = ({
  text,
  children,
}: {
  text: string;
  children: React.ReactNode;
}) => {
  const t = useT();
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
  };
  useEffect(() => setState("idle"), [text]);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <ActionButton icon={state === "done" ? Check : Copy} onClick={copy}>
        {children}
      </ActionButton>
      <span role="status" className="text-sm text-gray-600">
        {state === "done" && t("Kopiert")}
        {state === "failed" &&
          t("Kopieren geht hier nicht. Bitte den Text markieren.")}
      </span>
    </span>
  );
};

export interface TypedProvenance {
  source: string;
  asOf: string;
  assumed: boolean;
}

/** Where a number is from: every price needs it. */
export const ProvenanceFields = ({
  value,
  onChange,
  errors = {},
}: {
  value: TypedProvenance;
  onChange: (value: TypedProvenance) => void;
  errors?: { source?: string; asOf?: string };
}) => {
  const t = useT();
  return (
    <div className="grid gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <TextField
        label={t("Quelle")}
        placeholder={t("z. B. Preisliste, Telefonat")}
        value={value.source}
        maxLength={200}
        error={t(errors.source)}
        onChange={(source) => onChange({ ...value, source })}
      />
      <TextField
        label={t("Stand", "Quelle")}
        type="date"
        value={value.asOf}
        error={t(errors.asOf)}
        onChange={(asOf) => onChange({ ...value, asOf })}
      />
      <div className="sm:col-span-2">
        <CheckField
          label={t("Nur eine Annahme")}
          help={t(
            "Wird überall dazugeschrieben, bis jemand die Zahl bestätigt."
          )}
          checked={value.assumed}
          onChange={(assumed) => onChange({ ...value, assumed })}
        />
      </div>
    </div>
  );
};

export const newProvenance = (): TypedProvenance => ({
  source: "",
  asOf: todayInVienna(),
  assumed: false,
});
