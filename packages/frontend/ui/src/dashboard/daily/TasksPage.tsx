"use client";

import {
  useGetTaskPeopleQuery,
  useGetTasksQuery,
} from "@com.synergy/frontend-backend-dashboard/api/tasks";
import {
  DUE_FILTERS,
  type DueFilter,
  PROJECT_FILTERS,
  type ProjectFilter,
  TASK_STATES,
  type TaskRow,
  type TaskState,
} from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { ListTodo, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SidePanel } from "../calendar/SidePanel";
import {
  ActionButton,
  CheckField,
  Choice,
  QueryState,
  SelectField,
} from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { TaskForm } from "./TaskForm";
import { TaskItem, useTaskState } from "./TaskItem";
import {
  keepTaskView,
  loadTaskView,
  STANDARD_VIEW,
  type TaskView,
} from "./taskView";
import { useT } from "../shared/language/useT";

const STATES = Object.keys(TASK_STATES) as TaskState[];

const BoardCard = ({
  task,
  onOpen,
}: {
  task: TaskRow;
  onOpen: (task: TaskRow) => void;
}) => {
  const t = useT();
  const { isBusy, setState } = useTaskState(task);
  return (
    <li className="rounded-lg border border-gray-200 bg-white pr-3 shadow-sm">
      <TaskItem task={task} onOpen={onOpen}>
        {task.kind === "task" && task.mayTick && (
          <SelectField
            label={t(`Stand von „${task.title}“`)}
            hideLabel
            className="mt-2 max-w-[12rem]"
            options={t.all(TASK_STATES)}
            value={task.state}
            disabled={isBusy}
            onChange={(state) => setState(state as TaskState)}
          />
        )}
      </TaskItem>
    </li>
  );
};

const Board = ({
  rows,
  onOpen,
}: {
  rows: readonly TaskRow[];
  onOpen: (task: TaskRow) => void;
}) => {
  const t = useT();
  return (
    <div className="grid gap-4 md:grid-cols-3 md:items-start">
      {STATES.map((state) => {
        const there = rows.filter((row) => row.state === state);
        return (
          <section
            key={state}
            aria-label={t(TASK_STATES[state])}
            className="rounded-xl bg-gray-100 p-3"
          >
            <h2 className="mb-2 text-sm font-semibold text-gray-700">
              {t(TASK_STATES[state])}{" "}
              <span className="font-normal text-gray-600">
                ({there.length})
              </span>
            </h2>
            <ul className="space-y-2">
              {there.map((task) => (
                <BoardCard key={task.key} task={task} onOpen={onOpen} />
              ))}
            </ul>
            {!there.length && (
              <p className="px-1 py-2 text-sm text-gray-600">
                {t("Nichts hier.")}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
};

const Tasks = ({ company }: { company: string }) => {
  const t = useT();
  const [view, setView] = useState<TaskView>(STANDARD_VIEW);
  const [isReady, setIsReady] = useState(false);
  // Only the browser knows it: after the first drawing.
  useEffect(() => {
    setView(loadTaskView(company));
    setIsReady(true);
  }, [company]);
  const set = (change: Partial<TaskView>) => {
    const next = { ...view, ...change };
    setView(next);
    keepTaskView(company, next);
  };

  const { layout, ...filters } = view;
  const isBoard = layout === "board";
  const query = useGetTasksQuery(
    { ...filters, done: filters.done || isBoard },
    { skip: !isReady, refetchOnMountOrArgChange: true, refetchOnFocus: true }
  );
  const people = useGetTaskPeopleQuery(null).data?.data.people ?? [];
  const { canSearchUsers } = useAccess();
  const [open, setOpen] = useState<TaskRow | "new" | null>(null);
  const rows = query.currentData?.data.rows;

  // „Suche“ leads to one task.
  const wanted = useSearchParams().get("aufgabe");
  const [isShown, setIsShown] = useState(false);
  const single = useGetTasksQuery(
    { who: "all", due: "any", project: "any", done: true },
    { skip: !wanted || isShown }
  );
  useEffect(() => {
    const found = single.data?.data.rows.find(({ id }) => id === wanted);
    if (found && !isShown) {
      setOpen(found);
      setIsShown(true);
    }
  }, [single.data, wanted, isShown]);

  const isFiltered =
    view.who !== "me" || view.due !== "any" || view.project !== "any";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Choice
          label={t("Ansicht")}
          options={{ list: t("Liste"), board: t("Brett") }}
          value={layout}
          onChange={(next) => set({ layout: next })}
        />
        <ActionButton
          variant="primary"
          icon={Plus}
          onClick={() => setOpen("new")}
        >
          {t("Neue Aufgabe")}
        </ActionButton>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <SelectField
          label={t("Von wem?")}
          options={{
            me: t("Meine"),
            all: t("Alle"),
            nobody: t("Noch niemand zuständig"),
            ...(canSearchUsers
              ? Object.fromEntries(people.map(({ _id, name }) => [_id, name]))
              : {}),
          }}
          value={view.who}
          onChange={(who) => set({ who })}
        />
        <SelectField
          label={t("Bis wann?")}
          options={t.all(DUE_FILTERS)}
          value={view.due}
          onChange={(due) => set({ due: due as DueFilter })}
        />
        <SelectField
          label={t("Wozu?")}
          options={t.all(PROJECT_FILTERS)}
          value={view.project}
          onChange={(project) => set({ project: project as ProjectFilter })}
        />
      </div>
      {!rows ? (
        <QueryState
          query={query}
          failed={t("Die Aufgaben konnten nicht geladen werden.")}
        />
      ) : isBoard ? (
        <Board rows={rows} onOpen={setOpen} />
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
          {rows.length ? (
            <ul className="divide-y divide-gray-100 pr-3">
              {rows.map((task) => (
                <li key={task.key}>
                  <TaskItem task={task} onOpen={setOpen} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={ListTodo}
              title={t(
                isFiltered ? "Nichts mit dieser Auswahl" : "Nichts offen"
              )}
              action={
                isFiltered && (
                  <ActionButton
                    onClick={() => set({ ...STANDARD_VIEW, layout })}
                  >
                    {t("Meine Aufgaben zeigen")}
                  </ActionButton>
                )
              }
            />
          )}
        </div>
      )}
      {query.currentData?.data.hasMore && (
        <p className="mt-3 text-sm text-gray-600">
          {t("Es gibt noch mehr. Mit der Auswahl oben wird die Liste kürzer.")}
        </p>
      )}
      {!isBoard && (
        <div className="mt-2">
          <CheckField
            label={t("Auch Erledigtes der letzten zwei Wochen")}
            checked={view.done}
            onChange={(done) => set({ done })}
          />
        </div>
      )}
      {open && (
        <SidePanel
          title={t(open === "new" ? "Neue Aufgabe" : "Aufgabe")}
          onClose={() => setOpen(null)}
          wide
        >
          {open === "new" || open.mayEdit ? (
            <TaskForm
              task={open === "new" ? undefined : open}
              onDone={() => setOpen(null)}
            />
          ) : (
            <div className="space-y-2 text-sm text-gray-900">
              <p className="break-words text-base font-semibold">
                {open.title}
              </p>
              <p className="whitespace-pre-wrap break-words">
                {open.note || t("Ohne Notiz.")}
              </p>
            </div>
          )}
        </SidePanel>
      )}
    </>
  );
};

/** „Alle Aufgaben“: over all projects, and those without one. */
export const TasksPage = () => {
  const t = useT();
  const { me, canViewMontageCalendar, canSearchUsers } = useAccess();
  return (
    <PageShell title={t("Aufgaben")}>
      <FeatureGate
        feature="allTasks"
        allowed={canViewMontageCalendar || canSearchUsers}
      >
        {me && <Tasks company={me.company.id} />}
      </FeatureGate>
    </PageShell>
  );
};

export default TasksPage;
