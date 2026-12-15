"use client";
import { StepInterface } from "@com.synergy/frontend-backend-dashboard/step";
import {
  useAddStepMutation,
  useGetStepsQuery,
} from "@com.synergy/frontend-backend-dashboard/stepApi";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import CurrentStepControl from "./CurrentStepControl";
import { useGetSubmitMembersQuery } from "@com.synergy/frontend-backend-dashboard/membersApi";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { stepParticipants } from "./stepParticipants";
import { StepTemplatesPanel } from "./templates/StepTemplatesPanel";
import { Types } from "mongoose";
import { useEffect, useMemo, useState } from "react";

/* eslint-disable-next-line */
export interface StepsListProps {
  params: { id: string };
  className?: string;
}

export const StepsList = (props: StepsListProps) => {
  const {
    params: { id: submitId },
    className,
  } = props;

  const {
    data: submits,
    isLoading: isGetStepsLoading,
    error,
  } = useGetStepsQuery(submitId, {
    refetchOnFocus: true,
    refetchOnReconnect: true,
    refetchOnMountOrArgChange: true,
  });

  // The current step of the Anfrage (its status).
  const { data: submit } = useGetSubmitQuery(submitId);
  const currentStepId = submit?.data?.currentStepId
    ? String(submit.data.currentStepId)
    : null;
  const currentIndex = currentStepId
    ? (submits?.data?.steps ?? []).findIndex(
        (step: any) => String(step._id) === currentStepId
      )
    : -1;

  // Names of the people assigned to each step.
  const { data: membersData } = useGetSubmitMembersQuery(submitId);
  const people = membersData?.data?.users;

  // Vorlagen: admins and "Projekte anlegen". Open by themselves while the
  // Anfrage has no steps, else behind a button.
  const { hasRight } = useAccess();
  const canUseTemplates = hasRight("all:*", "submit:*");
  const [showTemplates, setShowTemplates] = useState(false);
  const stepTitles = useMemo(
    () =>
      (submits?.data?.steps ?? []).map((step: any) => String(step.title ?? "")),
    [submits?.data?.steps]
  );
  const hasSteps = stepTitles.length > 0;

  const [addStep, { isLoading: isAddStepLoading, error: addStepError }] =
    useAddStepMutation();

  const [newStep, setNewStep] = useState<Partial<StepInterface>>({
    order: submits?.data?.steps.length ? submits.data.steps.length + 1 : 1,
    title: "",
    description: JSON.parse("{}"),
    status: {
      message: "",
      code: "default_status",
      color: "CornflowerBlue",
    },
    submitId: new Types.ObjectId(submitId),
  });

  useEffect(() => {
    if (submits?.data?.steps.length) {
      setNewStep((prev) => ({
        ...prev,
        order: submits.data.steps.length + 1,
      }));
    }
  }, [submits?.data?.steps.length]);

  const createNewStep = () => {
    addStep({
      submitId: newStep.submitId || new Types.ObjectId(submitId),
      ...newStep,
    });
    setNewStep({
      ...newStep,
      title: "",
      status: {
        ...newStep.status,
        message: "",
        code: "default_status",
        color: "CornflowerBlue",
      },
    });
  };

  console.log("New step:", newStep);

  if (error) {
    return (
      <div className="flex flex-col gap-2 p-4 items-center justify-center h-full">
        <p className="text-red-500 font-bold text-lg">
          Ein Fehler ist aufgetreten.
        </p>
        <p className="text-gray-500">
          Bitte laden Sie die Seite neu oder versuchen Sie es später erneut.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col gap-2 pt-0 p-4 overflow-y-scroll h-full ${className}`}
    >
      {isGetStepsLoading ? (
        <div className="flex flex-col gap-2 animate-pulse">
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="border bg-synergy-light-grey border-synergy-light-grey p-4 rounded-xl"
            >
              <div className="h-6 bg-gray-300 rounded w-1/4 mb-2"></div>
              <div className="h-4 bg-gray-300 rounded w-1/3 mb-1"></div>
              <div className="h-4 bg-gray-300 rounded w-1/3"></div>
            </div>
          ))}
        </div>
      ) : (
        submits?.data?.steps.map((step: any, index: number) => {
          // Steps before the current one are done, the ones after it open.
          const progress =
            currentIndex === -1
              ? null
              : index < currentIndex
                ? "done"
                : index === currentIndex
                  ? "current"
                  : "open";
          const participants = stepParticipants(step.members, people);
          return (
            <div
              key={step._id}
              className={`group p-2 rounded-xl hover:bg-synergy-light-grey transition-colors duration-200 ${
                progress === "current"
                  ? "border-2 border-synergy-light-blue"
                  : "border border-synergy-light-grey"
              } ${progress === "done" ? "opacity-70" : ""}`}
            >
              <Link
                href={`/dashboard/submits/${submitId}/steps/${step._id}/general`}
                className="block"
              >
                <p className="text-lg font-bold group-hover:underline">
                  {step.title}
                </p>
                {step?.status && (
                  <div className="flex items-center gap-2 mt-2">
                    <div
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: step.status?.color }}
                    ></div>
                    <p className="text-sm font-medium">
                      Status: {step?.status?.message}
                    </p>
                  </div>
                )}
                {progress === "done" && (
                  <p className="text-xs text-gray-500 mt-1">Erledigt</p>
                )}
                {progress === "open" && (
                  <p className="text-xs text-gray-500 mt-1">Offen</p>
                )}
                {participants.length > 0 && (
                  <ul
                    className="flex flex-wrap gap-1 mt-2"
                    aria-label="Teilnehmer"
                  >
                    {participants.map((person) => (
                      <li
                        key={person.id}
                        title={person.full}
                        className="px-2 py-0.5 rounded-full bg-gray-200 text-xs text-gray-700"
                      >
                        {person.short}
                      </li>
                    ))}
                  </ul>
                )}
                {/* {Object.values(submits.data[0].data[questionKey].form).map(
            (form: any) => {
              return (
                <div key={form.uid} className="mb-2">
                  <p className="text-sm">
                    <span className="font-bold">
                      {form.selected?.questionTitle}:
                    </span>
                    {form.selected?.selectedValue}
                  </p>
                </div>
              );
            }
          )} */}
              </Link>
              <CurrentStepControl
                submitId={submitId}
                stepId={String(step._id)}
              />
            </div>
          );
        })
      )}
      <form className="flex justify-between items-center gap-2 group border-2 border-dashed border-synergy-light-grey p-2 rounded-xl hover:bg-synergy-light-grey transition-colors duration-200">
        <div className="w-full">
          <input
            type="text"
            id="voice-search"
            className="bg-white p-0 !text-lg !font-bold group-hover:bg-synergy-light-grey transition-colors duration-200 border-none text-sm focus:ring-0 block w-full placeholder:text-lg placeholder:font-bold"
            placeholder="Titel"
            required
            value={newStep.title}
            onChange={(e) => setNewStep({ ...newStep, title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                createNewStep();
                console.log("Step submitted:", newStep);
              }
            }}
          />
          <div className="flex items-center gap-2 mt-2">
            <div className="w-max">
              <div
                className="w-4 h-4 rounded-full"
                style={{ backgroundColor: newStep.status?.color }}
              ></div>
            </div>

            <p className="text-sm font-medium">Status:</p>
            <input
              type="text"
              id="voice-search"
              className="bg-white p-0 group-hover:bg-synergy-light-grey transition-colors duration-200 border-none text-sm focus:ring-0 block w-full"
              placeholder="Statustext (optional)"
              value={newStep.status?.message}
              onChange={(e) =>
                setNewStep({
                  ...newStep,
                  status: {
                    ...newStep.status,
                    message: e.target.value,
                    code: newStep.status?.code || "default_status",
                    color: newStep.status?.color || "CornflowerBlue",
                  },
                })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  createNewStep();
                  console.log("Step submitted:", newStep);
                }
              }}
            />
          </div>
        </div>
        <button
          onClick={(e) => {
            e.preventDefault;
            createNewStep();
            console.log("Step submitted:", newStep);
          }}
          className="inline-flex items-center h-min gap-1 w-max px-4 py-2 rounded-lg text-gray-100 hover:text-white disabled:hover:text-gray-100 disabled:cursor-not-allowed bg-synergy-light-blue dark:bg-gray-800 dark:hover:bg-gray-700 dark:hover:text-white"
          disabled={isAddStepLoading || newStep.title === ""}
        >
          <span className="">Erstellen</span>
          {isAddStepLoading && (
            <svg
              aria-hidden="true"
              role="status"
              className="inline w-4 h-4 text-white animate-spin"
              viewBox="0 0 100 101"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z"
                fill="#E5E7EB"
              />
              <path
                d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z"
                fill="currentColor"
              />
            </svg>
          )}
        </button>
        {/* {Object.values(submits.data[0].data[questionKey].form).map(
        (form: any) => {
          return (
            <div key={form.uid} className="mb-2">
              <p className="text-sm">
                <span className="font-bold">
                  {form.selected?.questionTitle}:
                </span>
                {form.selected?.selectedValue}
              </p>
            </div>
          );
        }
      )} */}
      </form>
      {canUseTemplates && !isGetStepsLoading && hasSteps && (
        <button
          type="button"
          aria-expanded={showTemplates}
          onClick={() => setShowTemplates((shown) => !shown)}
          className="self-start text-sm text-synergy-light-blue underline hover:no-underline"
        >
          {showTemplates ? "Vorlagen ausblenden" : "Mit Vorlage vergleichen"}
        </button>
      )}
      {canUseTemplates &&
        !isGetStepsLoading &&
        (!hasSteps || showTemplates) && (
          <StepTemplatesPanel
            submitId={submitId}
            submit={submit?.data}
            stepTitles={stepTitles}
          />
        )}
    </div>
  );
};

export default StepsList;
