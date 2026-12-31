"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Plus,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { valueName } from "@com.synergy/frontend-backend-dashboard/forms/conditionChoices";
import {
  conditionWords,
  type FormCondition,
} from "@com.synergy/frontend-backend-dashboard/forms/conditions";
import {
  findQuestion,
  type FormPage,
  type FormQuestion,
  PAGE_END,
  type QuestionnaireDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  addPage,
  addQuestion,
  copyPage,
  copyQuestion,
  mayAddPage,
  mayAddQuestion,
  movePage,
  moveQuestion,
  removePage,
  removeQuestion,
} from "@com.synergy/frontend-backend-dashboard/forms/edit";
import type { QuestionKind } from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import {
  type FormProblem,
  pageName,
  questionName,
} from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { ActionButton, MoreMenu } from "../offers/fields";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { AddQuestion, KIND_ICONS } from "./AddQuestion";
import { PageSettings } from "./PageSettings";
import { QuestionSettings } from "./QuestionSettings";
import { useT } from "../shared/language/useT";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

/** Where somebody is: the preview shows this page and marks the question. */
export interface Place {
  page: string;
  /** Null: the page itself. */
  question: string | null;
  /** Its settings are open in the list. */
  isOpen: boolean;
}

/** „„Dach“ ist Flachdach“ with the words of the questionnaire. */
export const wordsIn = (
  definition: QuestionnaireDefinition,
  condition: FormCondition,
  t: Translate = asWritten
): string => {
  const find = (key: string) => findQuestion(definition, key)?.question;
  return conditionWords(
    condition,
    {
      question: (key) => {
        const question = find(key);
        return question ? questionName(question, t) : t("gelöschte Frage");
      },
      value: (key, value) => valueName(find(key), value, t),
    },
    t
  );
};

const Arrow = ({
  to,
  label,
  disabled,
  id,
  onClick,
}: {
  to: "up" | "down";
  label: string;
  disabled: boolean;
  id: string;
  onClick: () => void;
}) => {
  const Icon = to === "up" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      id={id}
      disabled={disabled}
      onClick={onClick}
      className={buttonClasses("quiet", "px-2")}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </button>
  );
};

const Warning = () => {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1 text-amber-800">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      {t("Bitte prüfen")}
    </span>
  );
};

interface RowActions {
  onMove: (by: 1 | -1) => void;
  onCopy: (() => void) | null;
  onDelete: (() => void) | null;
  onToggle: () => void;
}

const QuestionRow = ({
  definition,
  question,
  isOpen,
  isMarked,
  hasProblem,
  isFirst,
  isLast,
  onMove,
  onCopy,
  onDelete,
  onToggle,
  children,
}: {
  definition: QuestionnaireDefinition;
  question: FormQuestion;
  isOpen: boolean;
  isMarked: boolean;
  hasProblem: boolean;
  isFirst: boolean;
  isLast: boolean;
  children: React.ReactNode;
} & RowActions) => {
  const t = useT();
  const Icon = KIND_ICONS[question.kind];
  const name = questionName(question, t);
  return (
    <li
      className={`rounded-lg border bg-white ${
        isMarked ? "border-cyan-700" : "border-gray-200"
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-1 p-1.5">
        <button
          type="button"
          id={`open-${question.key}`}
          aria-expanded={isOpen}
          onClick={onToggle}
          className={`flex min-h-[44px] min-w-0 flex-1 basis-48 items-center gap-3 rounded-lg px-2 text-left text-sm hover:bg-gray-50 ${focusRing}`}
        >
          <Icon className="h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 break-words font-medium text-gray-900">
              {name}
              {question.required && (
                <span className="font-normal text-gray-600">
                  {" "}
                  {t("(Pflicht)")}
                </span>
              )}
            </span>
            {question.showIf && (
              <span className="line-clamp-2 break-words text-gray-600">
                {t(`nur, wenn ${wordsIn(definition, question.showIf, t)}`)}
              </span>
            )}
            {hasProblem && <Warning />}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-gray-500 ${isOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
        <span className="ml-auto flex shrink-0 items-center">
          <Arrow
            to="up"
            id={`up-${question.key}`}
            label={t(`„${name}“ nach oben`)}
            disabled={isFirst}
            onClick={() => onMove(-1)}
          />
          <Arrow
            to="down"
            id={`down-${question.key}`}
            label={t(`„${name}“ nach unten`)}
            disabled={isLast}
            onClick={() => onMove(1)}
          />
          <MoreMenu
            about={`„${name}“`}
            actions={[
              !!onCopy && { label: t("Kopieren"), onClick: onCopy },
              !!onDelete && {
                label: t("Löschen"),
                onClick: onDelete,
                isDanger: true,
              },
            ]}
          />
        </span>
      </div>
      {isOpen && children}
    </li>
  );
};

const jumpWords = (
  definition: QuestionnaireDefinition,
  page: FormPage,
  t: Translate
): string[] =>
  page.jumps.map(({ if: condition, to }) => {
    const index = definition.pages.findIndex(({ key }) => key === to);
    const target = t(
      to === PAGE_END
        ? "zum Ende"
        : index === -1
          ? "zu einer gelöschten Seite"
          : `zu ${t(pageName(definition.pages[index], index))}`
    );
    return t(
      condition
        ? `weiter ${target}, wenn ${wordsIn(definition, condition, t)}`
        : `weiter immer ${target}`
    );
  });

/** Pages and questions in their order, each with its settings below it. */
export const QuestionsPart = ({
  definition,
  place,
  problems,
  hiddenKinds,
  configurators,
  onPlace,
  onChange,
  onDelete,
}: {
  definition: QuestionnaireDefinition;
  place: Place;
  problems: readonly FormProblem[];
  hiddenKinds: readonly QuestionKind[];
  configurators: Record<string, string>;
  onPlace: (place: Place) => void;
  onChange: (definition: QuestionnaireDefinition) => void;
  /** Like a change, but one can take it back. */
  onDelete: (definition: QuestionnaireDefinition, what: string) => void;
}) => {
  const t = useT();
  const { pages } = definition;
  // A row that goes to another page is drawn anew and would lose the focus.
  const focus = useRef<string[]>([]);
  useEffect(() => {
    const [target] = focus.current
      .map((id) => document.getElementById(id) as HTMLButtonElement | null)
      .filter((button) => button && !button.disabled);
    if (focus.current.length) target?.focus();
    focus.current = [];
  });

  const isAt = (page: string, question: string | null) =>
    place.page === page && place.question === question;
  const toggle = (page: string, question: string | null) =>
    onPlace({
      page,
      question,
      isOpen: !(isAt(page, question) && place.isOpen),
    });
  const openNew = (
    made: { definition: QuestionnaireDefinition; key: string },
    page: string | null
  ) => {
    onChange(made.definition);
    onPlace(
      page === null
        ? { page: made.key, question: null, isOpen: true }
        : { page, question: made.key, isOpen: true }
    );
    focus.current = [`open-${made.key}`];
  };

  return (
    <div>
      <ol aria-label={t("Seiten")} className="flex flex-col gap-4">
        {pages.map((page, index) => {
          const name = t(pageName(page, index));
          const isOpen = isAt(page.key, null) && place.isOpen;
          const copy = () => {
            const made = copyPage(definition, page.key);
            if (made) openNew(made, null);
          };
          return (
            <li
              key={page.key}
              className={`rounded-xl border bg-white shadow-sm ${
                place.page === page.key
                  ? "border-cyan-700/50"
                  : "border-gray-200"
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-1 p-2 sm:px-3">
                <h3 className="min-w-0 flex-1 basis-48">
                  <button
                    type="button"
                    id={`open-${page.key}`}
                    aria-expanded={isOpen}
                    onClick={() => toggle(page.key, null)}
                    className={`flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-gray-50 ${focusRing}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-semibold text-gray-900">
                        {page.title.trim()
                          ? `${index + 1}. ${page.title}`
                          : t(`Seite ${index + 1}`)}
                      </span>
                      {jumpWords(definition, page, t).map((words, at) => (
                        <span key={at} className="block text-sm text-gray-600">
                          {words}
                        </span>
                      ))}
                      {problems.some(
                        (problem) =>
                          problem.page === page.key && !problem.question
                      ) && (
                        <span className="text-sm">
                          <Warning />
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-gray-500 ${isOpen ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                </h3>
                <span className="ml-auto flex shrink-0 items-center">
                  <Arrow
                    to="up"
                    id={`up-${page.key}`}
                    label={t(`${name} nach oben`)}
                    disabled={index === 0}
                    onClick={() => onChange(movePage(definition, page.key, -1))}
                  />
                  <Arrow
                    to="down"
                    id={`down-${page.key}`}
                    label={t(`${name} nach unten`)}
                    disabled={index === pages.length - 1}
                    onClick={() => onChange(movePage(definition, page.key, 1))}
                  />
                  <MoreMenu
                    about={name}
                    actions={[
                      mayAddPage(definition) && {
                        label: t("Seite kopieren"),
                        onClick: copy,
                      },
                      pages.length > 1 && {
                        label: t("Seite mit allen Fragen löschen"),
                        isDanger: true,
                        onClick: () => {
                          const next = pages[index + 1] ?? pages[index - 1];
                          onDelete(removePage(definition, page.key), name);
                          onPlace({
                            page: next.key,
                            question: null,
                            isOpen: false,
                          });
                          focus.current = [`open-${next.key}`];
                        },
                      },
                    ]}
                  />
                </span>
              </div>
              {isOpen && (
                <PageSettings
                  definition={definition}
                  page={page}
                  onChange={onChange}
                />
              )}
              <ol
                aria-label={t(`Fragen auf ${name}`)}
                className="flex flex-col gap-2 px-2 empty:hidden sm:px-3"
              >
                {page.questions.map((question, at) => (
                  <QuestionRow
                    key={question.key}
                    definition={definition}
                    question={question}
                    isOpen={isAt(page.key, question.key) && place.isOpen}
                    isMarked={isAt(page.key, question.key)}
                    hasProblem={problems.some(
                      (problem) => problem.question === question.key
                    )}
                    isFirst={index === 0 && at === 0}
                    isLast={
                      index === pages.length - 1 &&
                      at === page.questions.length - 1
                    }
                    onToggle={() => toggle(page.key, question.key)}
                    onMove={(by) => {
                      const next = moveQuestion(definition, question.key, by);
                      onChange(next);
                      onPlace({
                        page: findQuestion(next, question.key)!.page.key,
                        question: question.key,
                        isOpen: isAt(page.key, question.key) && place.isOpen,
                      });
                      focus.current = [
                        `${by === 1 ? "down" : "up"}-${question.key}`,
                        `open-${question.key}`,
                      ];
                    }}
                    onCopy={
                      mayAddQuestion(definition, question.kind)
                        ? () => {
                            const made = copyQuestion(definition, question.key);
                            if (made) openNew(made, page.key);
                          }
                        : null
                    }
                    onDelete={() => {
                      onDelete(
                        removeQuestion(definition, question.key),
                        `„${questionName(question, t)}“`
                      );
                      onPlace({
                        page: page.key,
                        question: null,
                        isOpen: false,
                      });
                      focus.current = [`open-${page.key}`];
                    }}
                  >
                    <QuestionSettings
                      definition={definition}
                      page={page.key}
                      question={question}
                      configurators={configurators}
                      onChange={(next) => {
                        onChange(next);
                        // „Steht auf“ may have moved it.
                        const found = findQuestion(next, question.key);
                        if (found && found.page.key !== page.key) {
                          onPlace({ ...place, page: found.page.key });
                          focus.current = [`open-${question.key}`];
                        }
                      }}
                    />
                  </QuestionRow>
                ))}
              </ol>
              <div className="p-2 sm:px-3">
                <AddQuestion
                  definition={definition}
                  hidden={hiddenKinds}
                  onAdd={(kind) =>
                    openNew(addQuestion(definition, page.key, kind), page.key)
                  }
                />
              </div>
            </li>
          );
        })}
      </ol>
      {mayAddPage(definition) && (
        <ActionButton
          icon={Plus}
          className="mt-4"
          onClick={() => openNew(addPage(definition), null)}
        >
          {t("Seite hinzufügen")}
        </ActionButton>
      )}
    </div>
  );
};

export default QuestionsPart;
