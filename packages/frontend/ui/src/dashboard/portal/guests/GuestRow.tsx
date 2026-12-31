"use client";

import { useState } from "react";
import { useUpdateGuestMutation } from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ASSIGNMENT_LEVELS,
  assignmentLabel,
  hasOpenQuestion,
  parseNote,
  periodText,
  QUALIFICATION_KINDS,
} from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import type { OwnerAssignment } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import { VALIDITY } from "@com.synergy/frontend-backend-dashboard/portal/qualifications";
import {
  ActionButton,
  ProblemText,
  Question,
  TextField,
} from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { AssignmentNotes } from "./AssignmentNotes";

/** One Subfirma of a project, as the company of the project sees it. */
export const GuestRow = ({
  submitId,
  job,
}: {
  submitId: string;
  job: OwnerAssignment;
}) => {
  const [update, { isLoading }] = useUpdateGuestMutation();
  const [isEnding, setIsEnding] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const name = job.company?.name ?? job.emailAddress;
  const { text: state, tone } = assignmentLabel(job, "owner");
  const isOpen = job.state === "offered" || job.state === "accepted";
  const isCustomer = job.kind === "customer";

  const run = async (
    change: { action: "end" } | { action: "answer"; text: string }
  ) => {
    setProblem(null);
    const result = await update({ submitId, guestId: job.id, change });
    if ("error" in result) {
      setProblem(settingsProblem(result.error).message);
      return;
    }
    setText("");
    setIsEnding(false);
  };
  const answer = () => {
    const note = parseNote(text);
    if ("error" in note) setProblem(note.error);
    else void run({ action: "answer", text: note.value });
  };

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-words font-semibold text-gray-900">
          {name}
        </h3>
        <StatusBadge tone={tone}>
          {isCustomer && isOpen ? "Ist der Kunde" : state}
        </StatusBadge>
      </div>
      {isCustomer && (
        <p className="mt-1 text-sm text-gray-600">
          {[
            job.projectNumber && `Projektnummer ${job.projectNumber}`,
            job.costCentre && `Kostenstelle ${job.costCentre}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {!isCustomer && (
        <p className="mt-1 break-words text-sm text-gray-900">{job.scope}</p>
      )}
      {!isCustomer && (
        <p className="mt-1 text-sm text-gray-600">
          {periodText(job)} · {ASSIGNMENT_LEVELS[job.level].name}
          {job.amountCents !== null &&
            ` · ${formatCents(job.amountCents)} netto`}
        </p>
      )}
      {job.people.length > 0 && (
        <p className="mt-1 text-sm text-gray-600">
          {job.state === "accepted" ? "Dabei: " : "Waren dabei: "}
          {job.people.map((person) => person.name).join(", ")}
        </p>
      )}
      {job.requirements.some(({ state: valid }) => valid) && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {job.requirements.map(
            ({ kind, state: valid }) =>
              valid && (
                <li key={kind}>
                  <StatusBadge tone={VALIDITY[valid].tone}>
                    {QUALIFICATION_KINDS[kind]} {VALIDITY[valid].text}
                  </StatusBadge>
                </li>
              )
          )}
        </ul>
      )}
      <AssignmentNotes notes={job.notes} side="owner" other={name} />
      {hasOpenQuestion(job.state, job.notes) && (
        <div className="mt-3 space-y-3">
          <TextField
            label="Ihre Antwort"
            rows={3}
            value={text}
            onChange={setText}
          />
          <ActionButton variant="primary" isBusy={isLoading} onClick={answer}>
            Antworten
          </ActionButton>
        </div>
      )}
      <ProblemText className="mt-3">{problem}</ProblemText>
      {isOpen && (
        <div className="mt-3">
          {isEnding ? (
            <Question
              confirm={job.state === "accepted" ? "Beenden" : "Zurückziehen"}
              variant="danger"
              isBusy={isLoading}
              onConfirm={() => run({ action: "end" })}
              onCancel={() => setIsEnding(false)}
            >
              {job.state === "accepted"
                ? `Danach kommt niemand von ${name} mehr in dieses Projekt. Was die Leute gemacht haben, bleibt.`
                : "Das Angebot gilt dann nicht mehr."}
            </Question>
          ) : (
            <ActionButton onClick={() => setIsEnding(true)}>
              {job.state === "accepted"
                ? isCustomer
                  ? "Zugang der Firma beenden"
                  : "Auftrag beenden"
                : "Angebot zurückziehen"}
            </ActionButton>
          )}
        </div>
      )}
    </li>
  );
};
