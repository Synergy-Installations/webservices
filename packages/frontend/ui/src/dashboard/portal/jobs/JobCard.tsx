"use client";

import { useState } from "react";
import {
  useAnswerJobMutation,
  useSetJobPeopleMutation,
} from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ASSIGNMENT_LEVELS,
  assignmentLabel,
  parseNote,
  periodText,
  QUALIFICATION_KINDS,
} from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import type { GuestJob } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  CheckField,
  ProblemText,
  Question,
  TextField,
} from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { buttonClasses } from "../../shared/page/classes";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { AssignmentNotes } from "../guests/AssignmentNotes";
import { JobInvoices } from "../settlement/JobInvoices";
import { useT } from "../../shared/language/useT";

type Ask = "question" | "decline" | "end" | null;

/** Who of the own company works in the project. */
const JobPeople = ({
  job,
  people,
}: {
  job: GuestJob;
  people: { id: string; name: string }[];
}) => {
  const t = useT();
  const [save, { isLoading }] = useSetJobPeopleMutation();
  const [chosen, setChosen] = useState(job.people);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const isSame =
    chosen.length === job.people.length &&
    chosen.every((id) => job.people.includes(id));

  const submit = async () => {
    setProblem(null);
    setMessage("");
    const result = await save({ jobId: job.id, userIds: chosen });
    if ("error" in result) {
      setProblem(settingsProblem(result.error).message);
      return;
    }
    const { job: saved, refused } = result.data!.data;
    setChosen(saved.people);
    const names = people
      .filter(({ id }) => refused.includes(id))
      .map(({ name }) => name)
      .join(", ");
    setMessage(
      names
        ? `Gespeichert, aber ohne ${names}: schon auf anderem Weg im Projekt oder von ${job.owner.name} herausgenommen.`
        : "Gespeichert."
    );
  };
  return (
    <fieldset className="mt-3">
      <legend className="text-sm font-medium text-gray-900">
        {t("Wer arbeitet mit?")}
      </legend>
      <div className="grid sm:grid-cols-2">
        {people.map(({ id, name }) => (
          <CheckField
            key={id}
            label={name}
            help={t(
              job.keptOut.includes(id)
                ? `Von ${job.owner.name} herausgenommen.`
                : undefined
            )}
            disabled={job.keptOut.includes(id)}
            checked={chosen.includes(id)}
            onChange={(isOn) =>
              setChosen(
                isOn ? [...chosen, id] : chosen.filter((entry) => entry !== id)
              )
            }
          />
        ))}
      </div>
      <ProblemText>{t(problem)}</ProblemText>
      <p role="status" className="text-sm text-gray-600">
        {t(message)}
      </p>
      {!isSame && (
        <ActionButton
          variant="primary"
          className="mt-2"
          isBusy={isLoading}
          onClick={submit}
        >
          {t("Einteilen")}
        </ActionButton>
      )}
    </fieldset>
  );
};

/** A job of another company: answer it, send people, end it. */
export const JobCard = ({
  job,
  people,
  isReadOnly = false,
}: {
  job: GuestJob;
  people: { id: string; name: string }[];
  /** Nobody can answer for a company that does not exist yet. */
  isReadOnly?: boolean;
}) => {
  const t = useT();
  const { me } = useAccess();
  const [answer, { isLoading }] = useAnswerJobMutation();
  const [asking, setAsking] = useState<Ask>(null);
  const [text, setText] = useState("");
  const [isBilling, setIsBilling] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { text: state, tone } = assignmentLabel(job, "guest");
  const isOffer = job.state === "offered";

  const run = async (
    body:
      | { action: "accept" | "decline" | "end" }
      | { action: "ask"; text: string }
  ) => {
    setProblem(null);
    const result = await answer({ jobId: job.id, answer: body });
    if ("error" in result) {
      setProblem(settingsProblem(result.error).message);
      return;
    }
    setAsking(null);
    setText("");
  };
  const ask = () => {
    const note = parseNote(text);
    if ("error" in note) setProblem(note.error);
    else void run({ action: "ask", text: note.value });
  };
  const needed = job.requirements.map(({ kind }) => QUALIFICATION_KINDS[kind]);

  return (
    <article className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-words font-semibold text-gray-900">
          {job.scope}
        </h3>
        <StatusBadge tone={tone}>{t(state)}</StatusBadge>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {job.owner.name} · {t(periodText(job))}
      </p>
      <p className="mt-1 text-sm text-gray-600">
        {t(ASSIGNMENT_LEVELS[job.level].name)}
        {job.amountCents !== null &&
          t(` · ${formatCents(job.amountCents)} netto`)}
        {needed.length > 0 && t(` · Verlangt: ${needed.join(", ")}`)}
      </p>
      <AssignmentNotes notes={job.notes} side="guest" other={job.owner.name} />

      {job.project && (
        <div className="mt-3 text-sm text-gray-900">
          <p>{t(`Projekt: ${job.project.title}`)}</p>
          {me && job.people.includes(me.dbUserId) ? (
            <Link
              href={`/dashboard/submits/${job.project.id}`}
              className={buttonClasses("secondary", "mt-2")}
            >
              {t("Projekt öffnen")}
            </Link>
          ) : (
            <p className="mt-1 text-gray-600">
              {t("Öffnen können es alle, die unten eingeteilt sind.")}
            </p>
          )}
        </div>
      )}
      {job.state === "accepted" && (
        <JobPeople key={job.people.join()} job={job} people={people} />
      )}

      {job.isBillable && !isReadOnly && (
        <section className="mt-4 border-t border-gray-200 pt-3">
          {isBilling ? (
            <>
              <h4 className="mb-2 font-semibold text-gray-900">
                {t("Abrechnung")}
              </h4>
              <JobInvoices jobId={job.id} owner={job.owner.name} />
            </>
          ) : (
            <ActionButton onClick={() => setIsBilling(true)}>
              {t("Abrechnung")}
            </ActionButton>
          )}
        </section>
      )}

      <ProblemText className="mt-3">{t(problem)}</ProblemText>
      {!isReadOnly && isOffer && asking === null && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            onClick={() => run({ action: "accept" })}
          >
            {t("Annehmen")}
          </ActionButton>
          <ActionButton
            disabled={isLoading}
            onClick={() => setAsking("question")}
          >
            {t("Rückfrage stellen")}
          </ActionButton>
          <ActionButton
            variant="quiet"
            disabled={isLoading}
            onClick={() => setAsking("decline")}
          >
            {t("Ablehnen")}
          </ActionButton>
        </div>
      )}
      {asking === "question" && (
        <div className="mt-3 space-y-3">
          <TextField
            label={t(`Ihre Frage an ${job.owner.name}`)}
            rows={3}
            autoFocus
            value={text}
            onChange={setText}
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <ActionButton variant="primary" isBusy={isLoading} onClick={ask}>
              {t("Frage senden")}
            </ActionButton>
            <ActionButton disabled={isLoading} onClick={() => setAsking(null)}>
              {t("Abbrechen")}
            </ActionButton>
          </div>
        </div>
      )}
      {asking === "decline" && (
        <div className="mt-3">
          <Question
            confirm={t("Ablehnen")}
            isBusy={isLoading}
            onConfirm={() => run({ action: "decline" })}
            onCancel={() => setAsking(null)}
          >
            {t(
              `${job.owner.name} bekommt eine Nachricht. Annehmen geht danach nicht mehr.`
            )}
          </Question>
        </div>
      )}
      {job.state === "accepted" &&
        (asking === "end" ? (
          <div className="mt-3">
            <Question
              confirm={t("Auftrag beenden")}
              variant="danger"
              isBusy={isLoading}
              onConfirm={() => run({ action: "end" })}
              onCancel={() => setAsking(null)}
            >
              {t("Ihre Leute sehen das Projekt dann nicht mehr.")}
            </Question>
          </div>
        ) : (
          <ActionButton
            variant="flush"
            className="mt-2"
            onClick={() => setAsking("end")}
          >
            {t("Auftrag beenden")}
          </ActionButton>
        ))}
    </article>
  );
};
