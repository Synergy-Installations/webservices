"use client";

import { clsx } from "clsx";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  type AnswerErrors,
  pageErrors,
  readMontage,
  sortAnswers,
} from "@com.synergy/frontend-backend-dashboard/forms/answers";
import {
  questionsOf,
  type ShownDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import type { FormFile } from "@com.synergy/frontend-backend-dashboard/forms/files";
import type { ShownPage } from "@com.synergy/frontend-backend-dashboard/forms/flow";
import type { FormCompany } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { isHttpsAddress } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import type { CountReport } from "@com.synergy/frontend-backend-dashboard/forms/statistics";
import { formWords } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  type FieldContext,
  fieldId,
  focusRing,
  PrivacyLink,
  QuestionField,
  secondaryButton,
  useFormId,
} from "./fields";
import { FormSheet } from "./FormSheet";
import type { FormServer } from "./formServer";
import type { PvServer } from "./pvServer";
import { trialDates } from "./trial";
import { useUploads } from "./useUploads";

export interface FormRunnerProps {
  definition: ShownDefinition;
  company: FormCompany;
  /** "YYYY-MM-DD" */
  today: string;
  maxFileMb: number;
  /** Null: only a trial, nothing leaves the browser. */
  server: FormServer | null;
  pv?: PvServer | null;
  /** Another page, or the end: the page around it goes to its beginning. */
  onStep?: () => void;
  /** A part of a page changed far below, like a step of the PV-Konfigurator. */
  onShow?: (element: HTMLElement) => void;
  /** Leads away afterwards; without it only the button is there. */
  onLeave?: (url: string) => void;
}

type Phase =
  | { at: "questions" }
  | { at: "sending" }
  | { at: "done"; montage: "booked" | "taken" | null };

/** Keys are „frage“ or „frage.email“. */
const questionOf = (field: string): string => field.split(".")[0];

/**
 * A questionnaire page by page. The same code for visitors and for trying it
 * out in the editor; which page comes next and what is missing is decided in
 * forms/flow.ts and forms/answers.ts, on the server again.
 */
export const FormRunner = ({
  definition,
  company,
  today,
  maxFileMb,
  server,
  pv = null,
  onStep,
  onShow,
  onLeave,
}: FormRunnerProps) => {
  const id = useFormId();
  const { language, buttons, after } = definition;
  const words = useMemo(
    () => formWords(language, buttons),
    [language, buttons]
  );
  const rules = useMemo(
    () => ({ words, today, maxFileMb, language: definition.language }),
    [words, today, maxFileMb, definition.language]
  );
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [pageKey, setPageKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<AnswerErrors>({});
  const [problem, setProblem] = useState("");
  const [phase, setPhase] = useState<Phase>({ at: "questions" });
  const [hasOpenPart, setHasOpenPart] = useState(false);
  const extraNote = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const { shown } = sortAnswers(definition, answers, rules);
  const index = Math.max(
    0,
    shown.findIndex(({ page }) => page.key === pageKey)
  );
  const current: ShownPage | undefined = shown[index];
  const isLast = index >= shown.length - 1;

  // --- What is counted: numbers only, each at most once ---
  const counted = useRef(new Set<string>());
  const count = (report: CountReport) => {
    const name = `${report.what}-${report.page}`;
    if (counted.current.has(name)) return;
    counted.current.add(name);
    server?.count(report);
  };
  const begin = () => {
    count({ what: "started", page: "" });
    if (current) count({ what: "shown", page: current.page.key });
  };
  useEffect(() => {
    count({ what: "opened", page: "" });
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setAnswer = useCallback((key: string, value: unknown) => {
    setAnswers((before) => ({ ...before, [key]: value }));
    setErrors((before) =>
      Object.fromEntries(
        Object.entries(before).filter(([field]) => questionOf(field) !== key)
      )
    );
    setProblem("");
  }, []);

  const { addFiles, fileState, isUploading } = useUploads({
    words,
    maxFileMb,
    upload: server?.upload ?? null,
    onUploaded: useCallback((key: string, file: FormFile) => {
      setAnswers((before) => ({
        ...before,
        [key]: [...((before[key] as FormFile[] | undefined) ?? []), file],
      }));
    }, []),
  });

  const context: FieldContext = {
    words,
    language,
    today,
    id,
    privacyUrl: company.privacyUrl,
    saysFilesStay: company.saysFilesStay,
    fileState,
    addFiles: (question, files) => {
      begin();
      addFiles(
        question,
        files,
        ((answers[question.key] as FormFile[] | undefined) ?? []).length
      );
    },
    loadDates: () =>
      server ? server.dates(answers) : Promise.resolve(trialDates(today)),
    pv,
    onShow,
    onOpen: setHasOpenPart,
  };

  // A new page begins at its top, and screen readers hear its title. Also
  // after sending. Not when the questionnaire opens: it may be embedded.
  const place = phase.at === "done" ? "done" : (current?.page.key ?? "");
  const before = useRef(place);
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    if (before.current === place) return;
    before.current = place;
    heading.current?.focus({ preventScroll: true });
    step.current?.();
  }, [place]);

  /** To the first field that is wrong. */
  const showErrors = (found: AnswerErrors) => {
    setErrors(found);
    setProblem(words("checkFields"));
    const [first] = Object.keys(found);
    const page = shown.find(({ questions }) =>
      questions.some(({ key }) => key === questionOf(first ?? ""))
    );
    if (page) setPageKey(page.page.key);
    requestAnimationFrame(() => {
      const field =
        document.getElementById(fieldId(id, first)) ??
        document.getElementById(fieldId(id, questionOf(first)));
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "center" });
    });
  };

  const send = async () => {
    setPhase({ at: "sending" });
    setProblem("");
    if (!server) {
      const wish = questionsOf(definition).some(
        ({ key, kind }) => kind === "montage" && readMontage(answers[key])
      );
      setPhase({ at: "done", montage: wish ? "booked" : null });
      return;
    }
    try {
      const result = await server.send(answers, extraNote.current?.value ?? "");
      if ("error" in result) {
        setPhase({ at: "questions" });
        if (Object.keys(result.fields).length) showErrors(result.fields);
        else setProblem(result.error || words("failed"));
        return;
      }
      setPhase({ at: "done", montage: result.montage });
      // With a new time to tell the visitor stays here.
      if (
        after.kind === "redirect" &&
        result.montage !== "taken" &&
        isHttpsAddress(after.url)
      ) {
        onLeave?.(after.url);
      }
    } catch (error) {
      console.error("FORM_NOT_SENT", error);
      setPhase({ at: "questions" });
      setProblem(words("failed"));
    }
  };

  const goOn = (event: FormEvent) => {
    event.preventDefault();
    if (!current || phase.at === "sending") return;
    begin();
    const isWaiting = isLast
      ? isUploading
      : current.questions.some(({ key }) => fileState(key).loading.length);
    if (isWaiting) {
      setProblem(words("filesUploading"));
      return;
    }
    const found = pageErrors(current, answers, rules);
    if (Object.keys(found).length) {
      showErrors(found);
      return;
    }
    count({ what: "done", page: current.page.key });
    if (isLast) {
      send();
      return;
    }
    const next = shown[index + 1].page.key;
    count({ what: "shown", page: next });
    setErrors({});
    setProblem("");
    setPageKey(next);
  };

  const goBack = () => {
    setErrors({});
    setProblem("");
    setPageKey(shown[index - 1].page.key);
  };

  if (phase.at === "done") {
    const montage = questionsOf(definition).find(
      ({ kind }) => kind === "montage"
    );
    const day = montage && readMontage(answers[montage.key])?.day;
    const isLeaving = after.kind === "redirect" && isHttpsAddress(after.url);
    return (
      <FormSheet definition={definition} company={company}>
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-xl font-bold focus:outline-none"
        >
          {after.title || words("thanksTitle")}
        </h2>
        <p className="mt-2 whitespace-pre-line text-gray-700">
          {after.text || words("thanksText")}
        </p>
        {phase.montage && (
          <p className="mt-3 font-medium">
            {phase.montage === "booked" && day
              ? words("montageBooked", { day: formatDay(day) })
              : words("montageTaken")}
          </p>
        )}
        {isLeaving && server && phase.montage !== "taken" && (
          <p className="mt-3 text-gray-700">{words("redirecting")}</p>
        )}
        {isHttpsAddress(after.url) && (
          <a
            href={after.url}
            target="_top"
            className={clsx(mainButton, "mt-5")}
          >
            {words("thanksButton")}
          </a>
        )}
      </FormSheet>
    );
  }

  const isSending = phase.at === "sending";
  return (
    <FormSheet definition={definition} company={company}>
      {current && (
        <form
          noValidate
          onSubmit={goOn}
          aria-describedby={problem ? `${id}-problem` : undefined}
        >
          {shown.length > 1 && (
            <div className="mb-5">
              <p className="text-sm text-gray-600">
                {words("page", { page: index + 1, pages: shown.length })}
              </p>
              <div
                aria-hidden="true"
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200"
              >
                <div
                  className="h-full rounded-full bg-[color:var(--form-color)] transition-[width] motion-reduce:transition-none"
                  style={{ width: `${((index + 1) / shown.length) * 100}%` }}
                />
              </div>
            </div>
          )}
          <h2
            ref={heading}
            tabIndex={-1}
            className={clsx(
              "focus:outline-none",
              current.page.title ? "text-xl font-bold" : "sr-only"
            )}
          >
            {current.page.title ||
              words("page", { page: index + 1, pages: shown.length })}
          </h2>
          {current.page.text && (
            <p className="mt-2 whitespace-pre-line text-gray-700">
              {current.page.text}
            </p>
          )}
          <fieldset disabled={isSending} className="min-w-0">
            <div className="mt-5 space-y-6">
              {current.questions.map((question) => (
                <QuestionField
                  key={question.key}
                  question={question}
                  value={answers[question.key]}
                  onChange={(value) => {
                    begin();
                    setAnswer(question.key, value);
                  }}
                  errors={errors}
                  context={context}
                />
              ))}
            </div>
            {/* People do not see this field; programs fill it in. */}
            <div aria-hidden="true" className="absolute -left-[9999px]">
              <label>
                Website
                <input
                  ref={extraNote}
                  type="text"
                  name="extraNote"
                  tabIndex={-1}
                  autoComplete="off"
                />
              </label>
            </div>
            <p
              id={`${id}-problem`}
              role="alert"
              className={clsx("font-medium text-red-700", problem && "mt-6")}
            >
              {problem}
            </p>
            <div
              className={clsx(
                "mt-6 flex-wrap items-center gap-3",
                hasOpenPart ? "hidden" : "flex"
              )}
            >
              <button type="submit" className={mainButton}>
                {words(isSending ? "sending" : isLast ? "send" : "next")}
              </button>
              {index > 0 && (
                <button
                  type="button"
                  onClick={goBack}
                  className={secondaryButton}
                >
                  {words("back")}
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
      <p className="mt-8 border-t border-gray-300 pt-4 text-sm text-gray-600">
        {words("by", { company: company.name })}{" "}
        {company.privacyUrl && (
          <PrivacyLink url={company.privacyUrl} words={words} />
        )}
      </p>
    </FormSheet>
  );
};

const mainButton = clsx(
  "inline-flex min-h-[2.75rem] items-center justify-center rounded-[var(--form-radius)] bg-[color:var(--form-color)] px-6 py-2 font-semibold text-white hover:brightness-90 disabled:cursor-wait disabled:opacity-70",
  focusRing
);

export default FormRunner;
