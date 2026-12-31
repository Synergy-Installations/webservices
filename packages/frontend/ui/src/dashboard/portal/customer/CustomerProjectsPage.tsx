"use client";

import { Building2 } from "lucide-react";
import { useState } from "react";
import {
  type CustomerProject,
  useAddCustomerProjectMutation,
  useGetCustomerProjectsQuery,
  useLeaveCustomerProjectMutation,
  useSaveCustomerProjectMutation,
} from "@com.synergy/frontend-backend-dashboard/api/customerProjects";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  CheckField,
  ProblemText,
  Question,
  QueryState,
  TextField,
} from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { linkClasses } from "../../shared/page/classes";
import { EmptyState } from "../../shared/page/EmptyState";
import { PageShell } from "../../shared/page/PageShell";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { useT } from "../../shared/language/useT";

type Person = { id: string; name: string };

const EditProject = ({
  project,
  people,
  onDone,
}: {
  project: CustomerProject;
  people: Person[];
  onDone: () => void;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveCustomerProjectMutation();
  const [leave, leaving] = useLeaveCustomerProjectMutation();
  const [projectNumber, setProjectNumber] = useState(project.projectNumber);
  const [costCentre, setCostCentre] = useState(project.costCentre);
  const [userIds, setUserIds] = useState(project.people);
  const [isLeaving, setIsLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (
    work: () => Promise<{
      error?: unknown;
      data?: { data: { refused?: string[] } };
    }>
  ) => {
    setProblem(null);
    const { error, data } = await work();
    const refused = data?.data.refused;
    if (error) setProblem(settingsProblem(error).message);
    else if (refused?.length) {
      setProblem(
        `Gespeichert. Schon ohne die Firma in dem Projekt dabei: ${refused.join(", ")}.`
      );
    } else onDone();
  };
  return (
    <div className="mt-3 grid gap-4 rounded-lg bg-gray-50 p-3 sm:grid-cols-2 sm:p-4">
      <TextField
        label={t("Ihre Projektnummer")}
        maxLength={60}
        value={projectNumber}
        onChange={setProjectNumber}
      />
      <TextField
        label={t("Kostenstelle")}
        maxLength={60}
        value={costCentre}
        onChange={setCostCentre}
      />
      <fieldset className="sm:col-span-2">
        <legend className="text-sm text-gray-900">
          {t("Wer liest mit und gibt frei?")}
        </legend>
        <div className="grid sm:grid-cols-2">
          {people
            .filter(({ id }) => id !== project.customer.id)
            .map(({ id, name }) => (
              <CheckField
                key={id}
                label={name}
                checked={userIds.includes(id)}
                onChange={(isOn) =>
                  setUserIds(
                    isOn
                      ? [...userIds, id]
                      : userIds.filter((entry) => entry !== id)
                  )
                }
              />
            ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <ProblemText className="mb-3">{t(problem)}</ProblemText>
        {isLeaving ? (
          <Question
            confirm={t("Herausnehmen")}
            variant="danger"
            isBusy={leaving.isLoading}
            onConfirm={() => run(() => leave(project.id))}
            onCancel={() => setIsLeaving(false)}
          >
            {t("Danach sieht das Projekt nur noch, wer es beauftragt hat.")}
          </Question>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <ActionButton
              variant="primary"
              isBusy={isLoading}
              onClick={() =>
                run(() =>
                  save({
                    id: project.id,
                    change: { projectNumber, costCentre, userIds },
                  })
                )
              }
            >
              {t("Speichern")}
            </ActionButton>
            <ActionButton disabled={isLoading} onClick={onDone}>
              {t("Abbrechen")}
            </ActionButton>
            <ActionButton variant="quiet" onClick={() => setIsLeaving(true)}>
              {t("Aus der Firma herausnehmen")}
            </ActionButton>
          </div>
        )}
      </div>
    </div>
  );
};

const ProjectRow = ({
  project,
  people,
  mayManage,
}: {
  project: CustomerProject;
  people: Person[];
  mayManage: boolean;
}) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const names = [
    project.customer.name,
    ...people
      .filter(
        ({ id }) => project.people.includes(id) && id !== project.customer.id
      )
      .map(({ name }) => name),
  ]
    .filter(Boolean)
    .join(", ");
  const numbers = [
    project.projectNumber && t(`Projekt ${project.projectNumber}`),
    project.costCentre && t(`Kostenstelle ${project.costCentre}`),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/dashboard/submits/${project.submitId}`}
          className={`min-w-0 break-words font-semibold ${linkClasses}`}
        >
          {project.title}
        </Link>
        <StatusBadge tone={project.waiting ? "warning" : "info"}>
          {t(
            project.waiting
              ? "Zweite Freigabe fehlt"
              : project.state || "Noch offen"
          )}
        </StatusBadge>
      </div>
      <p className="mt-1 text-sm text-gray-600">{project.company}</p>
      {numbers && <p className="text-sm text-gray-600">{numbers}</p>}
      {names && <p className="text-sm text-gray-600">{t(`Dabei: ${names}`)}</p>}
      {mayManage &&
        (isOpen ? (
          <EditProject
            project={project}
            people={people}
            onDone={() => setIsOpen(false)}
          />
        ) : (
          <ActionButton variant="flush" onClick={() => setIsOpen(true)}>
            {t("Nummer und Leute ändern")}
          </ActionButton>
        ))}
    </li>
  );
};

/** „Unsere Projekte“: this company is the customer, wherever that is. */
export const CustomerProjectsPage = () => {
  const t = useT();
  const query = useGetCustomerProjectsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [add, { isLoading, originalArgs, error }] =
    useAddCustomerProjectMutation();
  const data = query.data?.data;
  return (
    <PageShell
      title={t("Projekte bei anderen Firmen")}
      intro={t("Hier ist Ihre Firma der Kunde, bei welcher Firma auch immer.")}
    >
      {!data ? (
        <QueryState
          query={query}
          failed={t("Die Projekte konnten nicht geladen werden.")}
        />
      ) : (
        <div className="space-y-4">
          {data.open.length > 0 && (
            <Card title={t("Noch nicht in der Firma")} highlight>
              <p className="mb-2 text-sm text-gray-600">
                {t(
                  "Diese Projekte sehen nur Sie. Übernehmen Sie, was zur Firma gehört."
                )}
              </p>
              <ul className="divide-y divide-gray-200">
                {data.open.map(({ submitId, title, company }) => (
                  <li
                    key={submitId}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <span className="min-w-0 text-sm">
                      <span className="block break-words font-medium text-gray-900">
                        {title}
                      </span>
                      <span className="text-gray-600">{company}</span>
                    </span>
                    <ActionButton
                      isBusy={isLoading && originalArgs === submitId}
                      disabled={isLoading}
                      onClick={() => add(submitId)}
                    >
                      {t("Übernehmen")}
                    </ActionButton>
                  </li>
                ))}
              </ul>
              <ProblemText className="mt-2">
                {t(error && settingsProblem(error).message)}
              </ProblemText>
            </Card>
          )}
          {data.projects.length ? (
            <Card title={t("Unsere Projekte")} icon={Building2}>
              <ul className="divide-y divide-gray-200">
                {data.projects.map((project) => (
                  <ProjectRow
                    key={project.id}
                    project={project}
                    people={data.people}
                    mayManage={data.mayManage}
                  />
                ))}
              </ul>
            </Card>
          ) : (
            !data.open.length && (
              <EmptyState icon={Building2} title={t("Noch keine Projekte")}>
                {t(
                  "Sobald jemand aus der Firma mit seiner E-Mail-Adresse Kunde eines Projekts ist, kann die Person es hier übernehmen."
                )}
              </EmptyState>
            )
          )}
        </div>
      )}
    </PageShell>
  );
};

export default CustomerProjectsPage;
