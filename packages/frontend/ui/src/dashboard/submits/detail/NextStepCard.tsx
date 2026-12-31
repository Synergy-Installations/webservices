import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ArrowRight, Footprints } from "lucide-react";
import { TeamName } from "../../companies/TeamName";
import { StepParticipant } from "../../steps/stepParticipants";
import { buttonClasses } from "../../shared/page/classes";
import { Card } from "../../shared/page/Card";
import { useStepTexts } from "../../steps/useStepTexts";
import { dueText, TaskSummary } from "../../steps/tasks/TaskSummary";
import { SubmitProgress } from "./submitProgress";
import { useT } from "../../shared/language/useT";

/** Nothing comes after it, or its name says that the work is over. */
const isLastStep = ({ current, isDone, position, total }: SubmitProgress) =>
  !!current && (isDone || (position !== null && position === total));

/** Title, explanation and button, depending on who looks. */
const contentOf = (
  progress: SubmitProgress,
  meaning: string,
  isCustomer: boolean,
  maySetStep: boolean
): { title: string; text: string; button: string } => {
  if (progress.isClosed) {
    return {
      title: "Projekt abgeschlossen",
      text: isCustomer ? "Hier ist nichts mehr zu tun." : "",
      button: progress.canOpenStep ? "Zum letzten Schritt" : "",
    };
  }
  if (progress.current) {
    return {
      title: progress.current,
      text: meaning,
      button: progress.canOpenStep ? "Zum Schritt" : "",
    };
  }
  if (isCustomer) {
    return {
      title: "Wir haben Ihre Anfrage erhalten",
      text: "Wir sehen sie uns an und melden uns bei Ihnen.",
      button: "",
    };
  }
  if (!maySetStep) {
    return {
      title: "Gerade läuft kein Schritt",
      text: "Sobald es weitergeht, sehen Sie es hier.",
      button: "",
    };
  }
  return progress.hasSteps
    ? {
        title: "Woran wird gerade gearbeitet?",
        text: "Öffnen Sie die Schritte und wählen Sie, womit es losgeht.",
        button: "Schritt auswählen",
      }
    : {
        title: "Noch keine Schritte",
        text: "Legen Sie die Schritte an, am schnellsten mit einer Vorlage.",
        button: "Schritte anlegen",
      };
};

/**
 * „Das passiert gerade“: the current step, what it means, who works on it,
 * whether the reader has to do something and what comes after.
 */
export const NextStepCard = ({
  submitId,
  progress,
  participants,
  currentStep,
  isCustomer,
  maySetStep,
  closingHref,
  className,
}: {
  submitId: string;
  progress: SubmitProgress;
  participants: StepParticipant[];
  /** The current step as the user got it, for its tasks and its date. */
  currentStep?: unknown;
  isCustomer: boolean;
  maySetStep: boolean;
  /** For the office: where the project is closed, on its last step. */
  closingHref?: string;
  className?: string;
}) => {
  const t = useT();
  const { textOf } = useStepTexts();
  const stepText = textOf(progress.current);
  const { title, text, button } = contentOf(
    progress,
    stepText.meaning,
    isCustomer,
    maySetStep
  );
  const stepsHref = `/dashboard/submits/${submitId}/steps`;
  const names = participants.map((person) => person.full).join(", ");

  return (
    <Card
      title={t(progress.isDone ? "Stand" : "Das passiert gerade")}
      icon={Footprints}
      highlight
      className={className}
    >
      <p className="text-xl font-bold text-gray-900">{t(title)}</p>
      {text && <p className="mt-1 text-gray-700">{t(text)}</p>}
      <TaskSummary
        step={currentStep}
        due={progress.isDone ? null : dueText(currentStep)}
      />
      {progress.next && (
        <p className="mt-2 text-sm text-gray-600">
          {t("Danach:")}{" "}
          <span className="font-medium text-gray-900">{progress.next}</span>
        </p>
      )}

      {progress.current && !progress.isClosed && (
        <dl className="mt-4 space-y-3 text-sm">
          {isCustomer && (
            <div>
              <dt className="font-semibold text-gray-900">
                {t("Muss ich etwas tun?")}
              </dt>
              <dd className="text-base text-gray-700">{stepText.customer}</dd>
            </div>
          )}
          {!progress.isDone && (
            <div>
              <dt className="font-semibold text-gray-900">
                {t(isCustomer ? "Wer kümmert sich darum?" : "Wer ist dabei?")}
              </dt>
              <dd className="text-base text-gray-700">
                {isCustomer ? (
                  <TeamName />
                ) : (
                  names || t("Noch niemand eingeteilt")
                )}
              </dd>
            </div>
          )}
        </dl>
      )}

      {button && (
        <Link
          href={
            progress.currentStepId && progress.canOpenStep
              ? `${stepsHref}/${progress.currentStepId}/general`
              : stepsHref
          }
          className={buttonClasses("primary", "mt-5 max-sm:w-full")}
        >
          {t(button)}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
      {closingHref && isLastStep(progress) && (
        <Link
          href={closingHref}
          className={buttonClasses("secondary", "mt-3 max-sm:w-full sm:ml-2")}
        >
          {t("Projekt abschließen")}
        </Link>
      )}
    </Card>
  );
};

export default NextStepCard;
