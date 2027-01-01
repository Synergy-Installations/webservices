"use client";

import { clsx } from "clsx";
import { FileText, Loader2, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useId, useRef, type ReactNode } from "react";
import {
  type AnswerErrors,
  readAddress,
  readContact,
  readMontage,
} from "@com.synergy/frontend-backend-dashboard/forms/answers";
import type {
  FormOption,
  FormQuestion,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  acceptOf,
  type FormFile,
} from "@com.synergy/frontend-backend-dashboard/forms/files";
import type {
  FormLanguage,
  FormWords,
} from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { readTypedNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { CalendarSlot } from "../shared/montage/MontageSlotCalendar";
import { FormIcon } from "./icons";
import { MontageField } from "./MontageField";
import type { PvServer } from "./pvServer";

/** Large, and only few questionnaires have it. */
const PvField = dynamic(() => import("./PvField"), { ssr: false });

export const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--form-color)]";
const input = clsx(
  "block w-full rounded-[var(--form-radius)] border border-gray-400 bg-white px-3 py-2.5 text-base text-gray-900 placeholder:text-gray-500 focus:border-[color:var(--form-color)] focus:ring-1 focus:ring-[color:var(--form-color)] aria-[invalid=true]:border-red-700",
  focusRing
);
const mark =
  "h-5 w-5 shrink-0 border-gray-500 text-[color:var(--form-color)] focus:ring-[color:var(--form-color)]";
export const secondaryButton = clsx(
  "inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-[var(--form-radius)] border border-gray-400 bg-white px-4 py-2 font-medium text-gray-900 hover:border-[color:var(--form-color)]",
  focusRing
);

/** Files on their way or refused, by question. */
export interface FileState {
  loading: string[];
  problem: string;
}

/** What the fields need besides their answer. */
export interface FieldContext {
  words: FormWords;
  language: FormLanguage;
  /** "YYYY-MM-DD" */
  today: string;
  /** Start of every id, so that two on one page do not mix. */
  id: string;
  privacyUrl: string;
  /** Say below the files that they stay as long as the Anfrage. */
  saysFilesStay: boolean;
  fileState: (question: string) => FileState;
  addFiles: (question: FormQuestion, files: File[]) => void;
  /** Free days for the answers so far. */
  loadDates: () => Promise<CalendarSlot[]>;
  pv: PvServer | null;
  onShow?: (element: HTMLElement) => void;
  /** Something with its own „Weiter“ is open: hide the one of the page. */
  onOpen?: (isOpen: boolean) => void;
}

export interface FieldProps {
  question: FormQuestion;
  value: unknown;
  onChange: (value: unknown) => void;
  /** All of this question, „frage“ or „frage.email“. */
  errors: AnswerErrors;
  context: FieldContext;
}

export const fieldId = (id: string, key: string): string =>
  `${id}-${key.replace(".", "-")}`;

const ErrorText = ({ id, text }: { id: string; text?: string }) =>
  text ? (
    <p id={id} className="mt-1.5 text-sm font-medium text-red-700">
      {text}
    </p>
  ) : null;

const Title = ({
  question,
  context: { words },
}: Pick<FieldProps, "question" | "context">) => (
  <>
    <span className="font-semibold">{question.title}</span>
    {!question.required && (
      <span className="ml-2 text-sm font-normal text-gray-600">
        {words("optional")}
      </span>
    )}
  </>
);

const Help = ({ id, text }: { id: string; text: string }) =>
  text ? (
    <p id={id} className="mt-1 whitespace-pre-line text-sm text-gray-600">
      {text}
    </p>
  ) : null;

/** One question that has one field: the title is its label. */
const Single = ({
  question,
  errors,
  context,
  children,
}: Pick<FieldProps, "question" | "errors" | "context"> & {
  children: (attributes: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
    "aria-required": boolean;
  }) => ReactNode;
}) => {
  const id = fieldId(context.id, question.key);
  const error = errors[question.key];
  return (
    <div>
      <label htmlFor={id} className="block">
        <Title question={question} context={context} />
      </label>
      <Help id={`${id}-help`} text={question.help} />
      <div className="mt-2">
        {children({
          id,
          "aria-invalid": !!error,
          "aria-describedby":
            [question.help && `${id}-help`, error && `${id}-error`]
              .filter(Boolean)
              .join(" ") || undefined,
          "aria-required": question.required,
        })}
      </div>
      <ErrorText id={`${id}-error`} text={error} />
    </div>
  );
};

/** One question with several fields or answers to choose from. */
const Group = ({
  question,
  errors,
  context,
  children,
}: Pick<FieldProps, "question" | "errors" | "context"> & {
  children: ReactNode;
}) => {
  const id = fieldId(context.id, question.key);
  const error = errors[question.key];
  return (
    <fieldset
      id={id}
      tabIndex={-1}
      className="min-w-0 focus:outline-none"
      aria-describedby={
        [question.help && `${id}-help`, error && `${id}-error`]
          .filter(Boolean)
          .join(" ") || undefined
      }
    >
      <legend className="block max-w-full p-0">
        <Title question={question} context={context} />
      </legend>
      <Help id={`${id}-help`} text={question.help} />
      <div className="mt-2">{children}</div>
      <ErrorText id={`${id}-error`} text={error} />
    </fieldset>
  );
};

const chosenLook = (isChosen: boolean) => ({
  borderColor: isChosen ? "var(--form-color)" : undefined,
  boxShadow: isChosen ? "inset 0 0 0 1px var(--form-color)" : undefined,
});
const answerBox =
  "border border-gray-400 bg-white rounded-[var(--form-radius)] cursor-pointer hover:border-[color:var(--form-color)] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[color:var(--form-color)]";

/** One or several of a list, below each other or as cards with pictures. */
const Options = (props: FieldProps) => {
  const { question, value, onChange, context } = props;
  const chosen = (Array.isArray(value) ? value : [value]).filter(
    (entry): entry is string => typeof entry === "string"
  );
  const pick = (key: string) => {
    if (!question.several) return onChange(key);
    // In the order of the list, however somebody clicked.
    onChange(
      question.options
        .map((option) => option.key)
        .filter((entry) =>
          entry === key ? !chosen.includes(key) : chosen.includes(entry)
        )
    );
  };
  const field = (option: FormOption, className: string) => (
    <input
      type={question.several ? "checkbox" : "radio"}
      name={`${context.id}-${question.key}`}
      value={option.key}
      checked={chosen.includes(option.key)}
      onChange={() => pick(option.key)}
      className={className}
    />
  );
  if (question.kind !== "cards") {
    return (
      <Group {...props}>
        <div className="space-y-2">
          {question.options.map((option) => (
            <label
              key={option.key}
              className={clsx(answerBox, "flex items-start gap-3 px-3 py-2.5")}
              style={chosenLook(chosen.includes(option.key))}
            >
              {field(
                option,
                clsx(
                  mark,
                  "mt-0.5 focus:ring-0 focus:ring-offset-0",
                  question.several && "rounded"
                )
              )}
              <span className="min-w-0">
                {option.label}
                {option.help && (
                  <span className="block text-sm text-gray-600">
                    {option.help}
                  </span>
                )}
              </span>
            </label>
          ))}
        </div>
      </Group>
    );
  }
  return (
    <Group {...props}>
      <div
        className="grid gap-3"
        // By the room there is, not by the window: it is often embedded.
        style={{
          gridTemplateColumns:
            "repeat(auto-fill, minmax(min(100%, 8.5rem), 1fr))",
        }}
      >
        {question.options.map((option) => (
          <label
            key={option.key}
            className={clsx(
              answerBox,
              "relative flex flex-col items-center gap-2 px-3 py-4 text-center"
            )}
            style={chosenLook(chosen.includes(option.key))}
          >
            {field(option, "sr-only")}
            {option.icon && (
              <span className="text-[color:var(--form-color)]">
                <FormIcon name={option.icon} />
              </span>
            )}
            <span className="font-medium leading-snug">{option.label}</span>
            {option.help && (
              <span className="text-sm leading-snug text-gray-600">
                {option.help}
              </span>
            )}
          </label>
        ))}
      </div>
    </Group>
  );
};

const YesNo = (props: FieldProps) => {
  const { question, value, onChange, context } = props;
  return (
    <Group {...props}>
      <div className="grid max-w-sm grid-cols-2 gap-3">
        {([true, false] as const).map((answer) => (
          <label
            key={String(answer)}
            className={clsx(
              answerBox,
              "flex min-h-[2.75rem] items-center justify-center gap-2 px-3 py-2.5 font-medium"
            )}
            style={chosenLook(value === answer)}
          >
            <input
              type="radio"
              name={`${context.id}-${question.key}`}
              checked={value === answer}
              onChange={() => onChange(answer)}
              className={clsx(mark, "focus:ring-0 focus:ring-offset-0")}
            />
            {context.words(answer ? "yes" : "no")}
          </label>
        ))}
      </div>
    </Group>
  );
};

const written = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? `${value}` : "";

const TextField = (props: FieldProps) => {
  const { question, value, onChange } = props;
  return (
    <Single {...props}>
      {(attributes) =>
        question.isLong ? (
          <textarea
            {...attributes}
            rows={5}
            value={written(value)}
            placeholder={question.placeholder}
            maxLength={question.maxLength}
            onChange={(event) => onChange(event.target.value)}
            className={input}
          />
        ) : (
          <input
            {...attributes}
            type={question.coreField === "phone" ? "tel" : "text"}
            autoComplete={
              question.coreField === "phone"
                ? "tel"
                : question.coreField === "name"
                  ? "name"
                  : undefined
            }
            value={written(value)}
            placeholder={question.placeholder}
            maxLength={question.maxLength}
            onChange={(event) => onChange(event.target.value)}
            className={input}
          />
        )
      }
    </Single>
  );
};

/**
 * What is typed stays as it is: „1.250“ is not done yet at „1.2“. Only the
 * slider gives a number.
 */
export const numberText = (value: unknown, language: FormLanguage): string =>
  typeof value === "number" && language === "de"
    ? `${value}`.replace(".", ",")
    : written(value);

const NumberField = (props: FieldProps) => {
  const { question, value, onChange, context } = props;
  const { min, max, step, unit } = question;
  const number = readTypedNumber(value, context.language);
  return (
    <Single {...props}>
      {(attributes) => (
        <>
          <div className="flex max-w-xs items-center gap-2">
            <input
              {...attributes}
              type="text"
              inputMode="decimal"
              value={numberText(value, context.language)}
              placeholder={question.placeholder}
              onChange={(event) => onChange(event.target.value)}
              className={input}
            />
            {unit && <span className="shrink-0 text-gray-700">{unit}</span>}
          </div>
          {question.hasSlider && min !== null && max !== null && (
            <input
              type="range"
              aria-label={question.title}
              min={min}
              max={max}
              step={step}
              value={Math.min(max, Math.max(min, number ?? min))}
              onChange={(event) => onChange(Number(event.target.value))}
              className="mt-3 h-8 w-full cursor-pointer accent-[color:var(--form-color)]"
            />
          )}
        </>
      )}
    </Single>
  );
};

const DateField = (props: FieldProps) => (
  <Single {...props}>
    {(attributes) => (
      <input
        {...attributes}
        type="date"
        min={props.question.onlyFuture ? props.context.today : undefined}
        value={written(props.value)}
        onChange={(event) => props.onChange(event.target.value)}
        className={clsx(input, "max-w-xs")}
      />
    )}
  </Single>
);

/** One of several fields of a question. */
const Part = ({
  name,
  label,
  isOptional = false,
  type = "text",
  autoComplete,
  value,
  onChange,
  props: { question, errors, context },
  className,
}: {
  name: string;
  label: string;
  isOptional?: boolean;
  type?: string;
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  props: FieldProps;
  className?: string;
}) => {
  const id = fieldId(context.id, `${question.key}.${name}`);
  const error = errors[`${question.key}.${name}`];
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {isOptional && (
          <span className="ml-2 font-normal text-gray-600">
            {context.words("optional")}
          </span>
        )}
      </label>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        value={value}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-required={!isOptional && question.required}
        onChange={(event) => onChange(event.target.value)}
        className={clsx(input, "mt-1")}
      />
      <ErrorText id={`${id}-error`} text={error} />
    </div>
  );
};

/** As typed; `readContact` and `readAddress` cut the spaces away. */
const partsOf = (value: unknown): Record<string, string> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, string>)
    : {};

const AddressField = (props: FieldProps) => {
  const { value, onChange, context } = props;
  const typed = { ...readAddress(value), ...partsOf(value) };
  const set = (field: string) => (text: string) =>
    onChange({ ...typed, [field]: text });
  return (
    <Group {...props}>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3">
        <Part
          name="street"
          label={context.words("street")}
          autoComplete="street-address"
          value={typed.street}
          onChange={set("street")}
          props={props}
          className="col-span-2"
        />
        <Part
          name="zip"
          label={context.words("zip")}
          autoComplete="postal-code"
          value={typed.zip}
          onChange={set("zip")}
          props={props}
        />
        <Part
          name="city"
          label={context.words("city")}
          autoComplete="address-level2"
          value={typed.city}
          onChange={set("city")}
          props={props}
        />
      </div>
    </Group>
  );
};

const ContactField = (props: FieldProps) => {
  const { question, value, onChange, context } = props;
  const typed = { ...readContact(value), ...partsOf(value) };
  const set = (field: string) => (text: string) =>
    onChange({ ...typed, [field]: text });
  return (
    <Group {...props}>
      <div className="space-y-3">
        <Part
          name="name"
          label={context.words("name")}
          autoComplete="name"
          value={typed.name}
          onChange={set("name")}
          props={props}
        />
        <Part
          name="email"
          label={context.words("emailLabel")}
          type="email"
          autoComplete="email"
          value={typed.email}
          onChange={set("email")}
          props={props}
        />
        {question.phone !== "off" && (
          <Part
            name="phone"
            label={context.words("phoneLabel")}
            type="tel"
            autoComplete="tel"
            isOptional={question.phone === "optional"}
            value={typed.phone}
            onChange={set("phone")}
            props={props}
          />
        )}
      </div>
    </Group>
  );
};

const sizeText = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;

const FilesField = (props: FieldProps) => {
  const { question, value, onChange, context } = props;
  const picker = useRef<HTMLInputElement>(null);
  const files = (Array.isArray(value) ? value : []) as FormFile[];
  const { loading, problem } = context.fileState(question.key);
  const isFull = files.length + loading.length >= question.maxFiles;
  return (
    <Group {...props}>
      {(files.length > 0 || loading.length > 0) && (
        <ul className="mb-3 space-y-2">
          {files.map((file) => (
            <li
              key={file.path}
              className="flex items-center gap-3 rounded-[var(--form-radius)] border border-gray-300 bg-white px-3 py-2"
            >
              <FileText
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-gray-600"
              />
              <span className="min-w-0 grow truncate">{file.name}</span>
              <span className="shrink-0 text-sm text-gray-600">
                {sizeText(file.size)}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange(files.filter(({ path }) => path !== file.path))
                }
                aria-label={`${context.words("remove")}: ${file.name}`}
                className={clsx("rounded p-2 hover:bg-gray-100", focusRing)}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </li>
          ))}
          {loading.map((name, index) => (
            <li
              key={`${name}-${index}`}
              className="flex items-center gap-3 px-3 py-2 text-gray-600"
            >
              <Loader2
                aria-hidden="true"
                className="h-5 w-5 shrink-0 animate-spin"
              />
              <span className="min-w-0 grow truncate">{name}</span>
              <span className="shrink-0 text-sm">
                {context.words("uploading")}
              </span>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={picker}
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        multiple={question.maxFiles > 1}
        accept={acceptOf(question.fileKinds)}
        onChange={(event) => {
          context.addFiles(question, Array.from(event.target.files ?? []));
          // The same file can be chosen again after it was refused.
          event.target.value = "";
        }}
        className="hidden"
      />
      {!isFull && (
        <button
          type="button"
          onClick={() => picker.current?.click()}
          className={secondaryButton}
        >
          {context.words("addFiles")}
        </button>
      )}
      {context.saysFilesStay && (
        <p className="mt-1.5 text-sm text-gray-600">
          {context.words("filesStay")}
        </p>
      )}
      <p role="status" className="mt-1.5 text-sm font-medium text-red-700">
        {problem}
      </p>
    </Group>
  );
};

const Consent = ({
  question,
  value,
  onChange,
  errors,
  context,
}: FieldProps) => {
  const id = fieldId(context.id, question.key);
  const error = errors[question.key];
  const { words, privacyUrl } = context;
  return (
    <div>
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          aria-invalid={!!error}
          aria-required={question.required}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className={clsx(mark, "mt-0.5 rounded", focusRing)}
        />
        <div className="min-w-0">
          <label htmlFor={id}>
            {question.title}
            {!question.required && (
              <span className="ml-2 text-sm text-gray-600">
                {words("optional")}
              </span>
            )}
          </label>
          {question.help && (
            <p className="mt-1 whitespace-pre-line text-sm text-gray-600">
              {question.help}
            </p>
          )}
          {question.isPrivacy && privacyUrl && (
            <p className="mt-1 text-sm">
              <PrivacyLink url={privacyUrl} words={words} />
            </p>
          )}
        </div>
      </div>
      <ErrorText id={`${id}-error`} text={error} />
    </div>
  );
};

/** Opens beside the questionnaire, so that nothing typed gets lost. */
export const PrivacyLink = ({
  url,
  words,
}: {
  url: string;
  words: FormWords;
}) => (
  <a
    href={url}
    target="_blank"
    rel="noopener noreferrer"
    className={clsx(
      "rounded text-[color:var(--form-color)] underline",
      focusRing
    )}
  >
    {words("privacy")}
  </a>
);

const Note = ({ question }: FieldProps) => (
  <div className="rounded-[var(--form-radius)] border-l-4 border-[color:var(--form-color)] bg-white/70 px-4 py-3">
    {question.title && <p className="font-semibold">{question.title}</p>}
    {question.help && (
      <p className="whitespace-pre-line text-gray-700">{question.help}</p>
    )}
  </div>
);

const Montage = (props: FieldProps) => (
  <Group {...props}>
    <MontageField
      value={readMontage(props.value)}
      onChange={props.onChange}
      load={props.context.loadDates}
      words={props.context.words}
      language={props.context.language}
    />
  </Group>
);

const Pv = (props: FieldProps) => {
  const { pv, words, language, onShow, onOpen } = props.context;
  return (
    <Group {...props}>
      {pv && (
        <PvField
          configurator={props.question.configurator}
          value={props.value}
          onChange={props.onChange}
          words={words}
          language={language}
          server={pv}
          onShow={onShow}
          onOpen={onOpen}
        />
      )}
    </Group>
  );
};

const FIELDS: Record<FormQuestion["kind"], (props: FieldProps) => ReactNode> = {
  choice: Options,
  multiple: Options,
  cards: Options,
  yesNo: YesNo,
  text: TextField,
  number: NumberField,
  date: DateField,
  address: AddressField,
  contact: ContactField,
  files: FilesField,
  note: Note,
  consent: Consent,
  montage: Montage,
  pv: Pv,
};

/** A question of any kind with its answer. */
export const QuestionField = (props: FieldProps) => {
  const Field = FIELDS[props.question.kind];
  return <Field {...props} />;
};

/** An id for a questionnaire that also works in selectors. */
export const useFormId = (): string => `f${useId().replace(/:/g, "")}`;
