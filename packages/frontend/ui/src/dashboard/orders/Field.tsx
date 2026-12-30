import { inputClasses } from "../shared/page/classes";

/** Label above a field, with a hint below it if there is one. */
export const Field = ({
  label,
  hint,
  className = "",
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) => (
  <label className={`block text-sm font-medium text-gray-900 ${className}`}>
    <span className="mb-1 block">{label}</span>
    {children}
    {hint && (
      <span className="mt-1 block font-normal text-gray-600">{hint}</span>
    )}
  </label>
);

/** A field with a text or number in it. */
export const TextField = ({
  label,
  hint,
  className,
  value,
  onChange,
  ...input
}: {
  label: string;
  hint?: string;
  className?: string;
  value: string;
  onChange: (value: string) => void;
} & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "className"
>) => (
  <Field label={label} hint={hint} className={className}>
    <input
      type="text"
      {...input}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={inputClasses}
    />
  </Field>
);

export const TextArea = ({
  label,
  hint,
  className,
  value,
  onChange,
  ...input
}: {
  label: string;
  hint?: string;
  className?: string;
  value: string;
  onChange: (value: string) => void;
} & Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange" | "className"
>) => (
  <Field label={label} hint={hint} className={className}>
    <textarea
      rows={3}
      {...input}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={inputClasses}
    />
  </Field>
);
