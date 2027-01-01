"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ChevronDown,
  ChevronRight,
  ListChecks,
  Plus,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { TeamName } from "../companies/TeamName";
import { stepServiceNames } from "../services/projectServices";
import { ProjectServicesDialog } from "../services/ProjectServicesDialog";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { AddStepForm } from "./AddStepForm";
import { AdvanceStep, CustomerMailNotice } from "./AdvanceStep";
import { StepMark } from "./StepMark";
import { StepDeleteQuestion } from "./StepDeleteQuestion";
import { StepMenu } from "./StepMenu";
import { stepParticipants } from "./stepParticipants";
import {
  advanceTarget,
  foldedDoneSteps,
  foldLabel,
  STEP_STATE_LABELS,
  StepState,
  stepStates,
} from "./stepStates";
import { dueText, TaskSummary } from "./tasks/TaskSummary";
import { UnreadBadge } from "../messages/UnreadBadge";
import { useUnread } from "../messages/useUnread";
import { StepTemplatesPanel } from "./templates/StepTemplatesPanel";
import {
  SetCurrentStep,
  useDeleteStep,
  useSetCurrentStep,
  useMoveStep,
  useStepsPage,
} from "./useStepsPage";
import { useStepTexts } from "./useStepTexts";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface StepsListProps {
  params: { id: string };
  className?: string;
}

/** Link of a step's name; its `after` makes the whole row clickable. */
const stretchedLink =
  "rounded focus:outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-cyan-700";

/** One step that is not the current one: a calm row. */
const StepRow = ({
  href,
  step,
  state,
  names,
  services,
  menu,
}: {
  href: string;
  step: any;
  state: StepState | null;
  names: string;
  /** Which service it is for; "" if there is nothing to tell apart. */
  services: string;
  menu: React.ReactNode;
}) => {
  const t = useT();
  const message = String(step.status?.message ?? "").trim();
  const details = [
    state && t(STEP_STATE_LABELS[state]),
    services,
    message,
    names,
  ].filter(Boolean);
  const due = state === "done" ? null : dueText(step);
  return (
    <div
      className={`relative flex min-h-[52px] min-w-0 flex-1 items-center gap-2 rounded-xl px-3 transition-colors hover:bg-white hover:shadow-sm ${
        state === "done" ? "py-1" : "py-2"
      }`}
    >
      <div className="min-w-0 flex-1">
        <h3
          className={`break-words ${
            state === "done"
              ? "text-sm text-gray-700"
              : "font-medium text-gray-800"
          }`}
        >
          <Link href={href} className={stretchedLink}>
            {step.title}
          </Link>
        </h3>
        {details.length > 0 && (
          <p className="break-words text-xs text-gray-600">
            {details.join(" · ")}
          </p>
        )}
        <TaskSummary step={step} due={due} small />
      </div>
      {menu || (
        <ChevronRight
          className="h-5 w-5 shrink-0 text-gray-400"
          aria-hidden="true"
        />
      )}
    </div>
  );
};

/** The step the Anfrage is at: what happens, who does it, how to go on. */
const CurrentStepCard = ({
  href,
  step,
  names,
  services,
  isCustomer,
  menu,
  next,
  change,
  customerEmail,
}: {
  href: string;
  step: any;
  names: string;
  services: string;
  isCustomer: boolean;
  menu: React.ReactNode;
  next: any;
  change: SetCurrentStep;
  customerEmail: string;
}) => {
  const t = useT();
  const { textOf } = useStepTexts();
  const text = textOf(step.title);
  const message = String(step.status?.message ?? "").trim();
  return (
    <div
      data-tour="current-step"
      className="relative min-w-0 flex-1 rounded-xl border border-l-4 border-gray-200 border-l-synergy-light-blue bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <StatusBadge tone="info">{t(STEP_STATE_LABELS.current)}</StatusBadge>
          <h3 className="mt-2 break-words text-xl font-bold text-gray-900">
            <Link href={href} className={stretchedLink} aria-current="step">
              {step.title}
            </Link>
          </h3>
          {services && <p className="text-sm text-gray-600">{services}</p>}
        </div>
        {menu && <div className="-mr-2 -mt-2">{menu}</div>}
      </div>
      {text.meaning && <p className="mt-1 text-gray-700">{t(text.meaning)}</p>}
      {message && <p className="mt-1 text-gray-700">{message}</p>}
      <TaskSummary step={step} due={dueText(step)} />
      <dl className="mt-3 space-y-2 text-sm">
        {isCustomer && (
          <div>
            <dt className="font-semibold text-gray-900">
              {t("Muss ich etwas tun?")}
            </dt>
            <dd className="text-base text-gray-700">{text.customer}</dd>
          </div>
        )}
        {(isCustomer || names) && (
          <div>
            <dt className="font-semibold text-gray-900">
              {t(isCustomer ? "Wer kümmert sich darum?" : "Wer ist dabei?")}
            </dt>
            <dd className="text-base text-gray-700">
              {isCustomer ? <TeamName /> : names}
            </dd>
          </div>
        )}
      </dl>
      {next ? (
        <AdvanceStep
          key={String(step._id)}
          step={step}
          next={next}
          change={change}
          customerEmail={customerEmail}
        />
      ) : (
        <p
          aria-hidden="true"
          className="mt-3 flex items-center gap-1 text-sm font-medium text-cyan-700"
        >
          {t("Schritt öffnen")}
          <ChevronRight className="h-4 w-4" />
        </p>
      )}
    </div>
  );
};

const Loading = () => {
  const t = useT();
  return (
    <div role="status" className="max-w-3xl animate-pulse space-y-3">
      <span className="sr-only">{t("Schritte werden geladen…")}</span>
      {[14, 36, 14, 14].map((height, index) => (
        <div key={index} className="flex gap-3">
          <div className="h-8 w-8 shrink-0 rounded-full bg-gray-200" />
          <div
            className={`flex-1 rounded-xl bg-gray-200 ${
              height === 36 ? "h-36" : "h-14"
            }`}
          />
        </div>
      ))}
    </div>
  );
};

/**
 * The steps of an Anfrage as a timeline, like tracking a parcel: what is
 * done, what happens now, what comes after.
 */
export const StepsList = ({
  params: { id: submitId },
  className = "",
}: StepsListProps) => {
  const t = useT();
  const {
    submit,
    steps,
    currentStepId,
    people,
    isCustomer,
    maySetStep,
    mayAddStep,
    mayUseTemplates,
    mayMoveSteps,
    seesAllSteps,
    mayDeleteStep,
    isLoading,
    error,
  } = useStepsPage(submitId);
  const change = useSetCurrentStep(submitId);
  const unread = useUnread();
  const removal = useDeleteStep(submitId);
  const move = useMoveStep(submitId, steps);
  const [isFoldOpen, setIsFoldOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const hasServices = useFeatures().isOn("services");
  const [isChoosing, setIsChoosing] = useState(false);

  if (error) {
    return (
      <div role="alert" className="max-w-3xl">
        <EmptyState
          icon={TriangleAlert}
          title={t("Die Schritte konnten nicht geladen werden.")}
          action={
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={buttonClasses("secondary")}
            >
              {t("Seite neu laden")}
            </button>
          }
        >
          {t("Bitte versuchen Sie es noch einmal.")}
        </EmptyState>
      </div>
    );
  }
  if (isLoading) return <Loading />;

  const states = stepStates(steps, currentStepId);
  const folded = foldedDoneSteps(states);
  const next = advanceTarget({
    steps,
    currentStepId,
    maySetStep,
    seesAllSteps,
  });
  const hasSteps = steps.length > 0;
  const hasCurrent = states.includes("current");
  const startWith =
    !currentStepId && maySetStep && seesAllSteps ? steps[0] : null;
  const hasPrimary = !!next || !!startWith;

  const templatesButton = mayUseTemplates && (
    <button
      type="button"
      aria-expanded={showTemplates}
      onClick={() => setShowTemplates((shown) => !shown)}
      className={buttonClasses(hasSteps ? "secondary" : "primary")}
    >
      {!hasSteps && <ListChecks className="h-4 w-4" aria-hidden="true" />}
      {t(
        showTemplates
          ? "Vorlage ausblenden"
          : hasSteps
            ? "Mit Vorlage vergleichen"
            : "Vorlage verwenden"
      )}
    </button>
  );
  const servicesButton = mayUseTemplates && hasServices && (
    <button
      type="button"
      onClick={() => setIsChoosing(true)}
      className={buttonClasses("secondary")}
    >
      {t("Leistungen wählen")}
    </button>
  );
  const addButton = mayAddStep && !isAdding && (
    <button
      type="button"
      onClick={() => setIsAdding(true)}
      className={buttonClasses("secondary")}
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      {t(hasSteps ? "Schritt hinzufügen" : "Schritt selbst anlegen")}
    </button>
  );

  return (
    <div className={`max-w-3xl ${className}`}>
      <h2 className="sr-only">{t("Schritte")}</h2>
      {change.failed && !next && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {t("Das hat nicht geklappt. Bitte noch einmal versuchen.")}
        </p>
      )}
      <CustomerMailNotice change={change} />
      {move.error && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {t(move.error)}
        </p>
      )}
      {removal.error && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {t(removal.error)}
        </p>
      )}

      {!hasSteps ? (
        <div className="rounded-xl border border-gray-200 bg-white">
          <EmptyState
            icon={ListChecks}
            title={t(
              mayAddStep ? "Noch keine Schritte" : "Hier ist noch nichts zu tun"
            )}
            action={
              (templatesButton || addButton) && (
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                  {templatesButton}
                  {servicesButton}
                  {addButton}
                </div>
              )
            }
          >
            {t(
              mayUseTemplates
                ? "Am schnellsten geht es mit der Vorlage: Sie schlägt die Schritte passend zur Anfrage vor."
                : mayAddStep
                  ? "In den Schritten sehen alle, was gerade passiert und was noch kommt."
                  : "Sobald es einen Schritt für Sie gibt, sehen Sie ihn hier."
            )}
          </EmptyState>
        </div>
      ) : (
        <>
          {!currentStepId && (
            <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="font-semibold text-gray-900">
                {t("Gerade läuft kein Schritt.")}
              </p>
              <p className="mt-1 text-sm text-gray-700">
                {t(
                  !maySetStep
                    ? "Sobald es weitergeht, sehen Sie es hier."
                    : startWith
                      ? "Starten Sie mit dem ersten Schritt. Einen anderen wählen Sie bei ihm unter „Mehr“."
                      : "Wählen Sie beim richtigen Schritt „Mehr“ und dann „Als aktuellen Schritt setzen“."
                )}
              </p>
              {startWith && (
                <button
                  type="button"
                  disabled={change.isSaving}
                  onClick={() => change.setCurrent(String(startWith._id))}
                  className={buttonClasses(
                    "primary",
                    "mt-3 text-left max-sm:w-full"
                  )}
                >
                  {t(`Mit „${startWith.title}“ starten`)}
                </button>
              )}
            </div>
          )}

          <ol>
            {folded > 0 && (
              <li className="relative flex gap-3 pb-2">
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-4 top-8 w-0.5 -translate-x-1/2 bg-green-700/30"
                />
                <StepMark state="done" />
                <button
                  type="button"
                  aria-expanded={isFoldOpen}
                  onClick={() => setIsFoldOpen((open) => !open)}
                  className={`-mt-1.5 flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-left text-sm font-medium text-gray-700 hover:bg-white hover:text-gray-900 ${focusRing}`}
                >
                  {t(foldLabel(folded, isFoldOpen))}
                  {!isFoldOpen && (
                    <UnreadBadge
                      count={steps
                        .filter((_, index) => states[index] === "done")
                        .reduce(
                          (sum, { _id }) =>
                            sum + unread.ofPlace(submitId, String(_id)),
                          0
                        )}
                    />
                  )}
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 transition-transform ${
                      isFoldOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
              </li>
            )}
            {steps.map((step, index) => {
              const state = states[index];
              if (state === "done" && folded > 0 && !isFoldOpen) return null;
              const id = String(step._id);
              const href = `/dashboard/submits/${submitId}/steps/${id}/general`;
              const names = isCustomer
                ? ""
                : stepParticipants(step.members, people)
                    .map((person) => person.full)
                    .join(", ");
              const servicesText = hasServices
                ? stepServiceNames(submit, step)
                : "";
              const title = String(step.title ?? "");
              const isCurrent = state === "current";
              const mayDelete = mayDeleteStep(step);
              const menu =
                maySetStep || mayDelete || mayMoveSteps ? (
                  <StepMenu
                    stepId={id}
                    title={title}
                    isCurrent={isCurrent}
                    change={maySetStep ? change : null}
                    move={mayMoveSteps ? move : null}
                    canMoveUp={index > 0}
                    canMoveDown={index < steps.length - 1}
                    onDelete={
                      mayDelete
                        ? () => removal.ask({ stepId: id, title, isCurrent })
                        : null
                    }
                    isDeleting={removal.isDeleting}
                  />
                ) : null;
              return (
                <li key={id} className="relative flex gap-3 pb-2 last:pb-0">
                  {index < steps.length - 1 && (
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-0 left-4 top-8 w-0.5 -translate-x-1/2 ${
                        state === "done" ? "bg-green-700/30" : "bg-gray-200"
                      }`}
                    />
                  )}
                  <span className={state === "current" ? "pt-4" : "pt-2.5"}>
                    <StepMark state={state} />
                  </span>
                  <UnreadBadge
                    count={unread.ofPlace(submitId, id)}
                    className={`absolute left-5 z-10 ${isCurrent ? "top-2" : "top-1"}`}
                  />
                  <div className="min-w-0 flex-1">
                    {state === "current" ? (
                      <CurrentStepCard
                        href={href}
                        step={step}
                        names={names}
                        services={servicesText}
                        isCustomer={isCustomer}
                        menu={menu}
                        next={next}
                        change={change}
                        customerEmail={String(submit?.emailAddress ?? "")}
                      />
                    ) : (
                      <StepRow
                        href={href}
                        step={step}
                        state={state}
                        names={names}
                        services={servicesText}
                        menu={menu}
                      />
                    )}
                    {removal.asked?.stepId === id && (
                      <StepDeleteQuestion removal={removal} />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {(addButton || templatesButton) && (
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:pl-11">
              {addButton}
              {templatesButton}
              {servicesButton}
            </div>
          )}
        </>
      )}

      {/* For screen readers: what changed after „Ja, weiter“. */}
      <p role="status" className="sr-only">
        {hasCurrent &&
          t(`Läuft gerade: ${steps[states.indexOf("current")]?.title}`)}
      </p>

      {isChoosing && (
        <ProjectServicesDialog
          submitId={submitId}
          onClose={() => setIsChoosing(false)}
        />
      )}
      {mayAddStep && isAdding && (
        <AddStepForm
          submitId={submitId}
          order={steps.length + 1}
          primary={!hasPrimary}
          onClose={() => setIsAdding(false)}
        />
      )}
      {mayUseTemplates && showTemplates && (
        <div className="mt-4">
          <StepTemplatesPanel
            submitId={submitId}
            submit={submit}
            stepTitles={steps.map((step) => String(step.title ?? ""))}
          />
        </div>
      )}
    </div>
  );
};

export default StepsList;
