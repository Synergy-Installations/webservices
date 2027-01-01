"use client";

import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import {
  useAddTaskMutation,
  useChangeTaskMutation,
  useDeleteTaskMutation,
  type TaskView,
} from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  countTasks,
  TASK_LIMITS,
  taskCountLabel,
  tasksFromDescription,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { ListChecks, MoreHorizontal, Plus } from "lucide-react";
import { useState } from "react";
import { answerText } from "../../orders/answerText";
import { TaskOwnFields } from "../../builder/fields/OwnFields";
import { ConfirmRow } from "../../orders/ConfirmRow";
import { PhotoStrip } from "../../orders/PhotoStrip";
import { buttonClasses, inputClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

const itemClasses =
  "flex min-h-[44px] w-full items-center rounded-lg px-3 py-2 text-left text-sm text-gray-800 data-[focus]:bg-gray-100";

/** Title of a task and whether it needs a photo: new or changed. */
const TaskForm = ({
  task,
  submitLabel,
  isSaving,
  onSave,
  onClose,
}: {
  task?: TaskView;
  submitLabel: string;
  isSaving: boolean;
  onSave: (input: { title: string; needsPhoto: boolean }) => Promise<boolean>;
  onClose: () => void;
}) => {
  const t = useT();
  const [title, setTitle] = useState(task?.title ?? "");
  const [needsPhoto, setNeedsPhoto] = useState(task?.needsPhoto ?? false);
  return (
    <form
      className="space-y-3 rounded-lg bg-gray-50 p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (title.trim() && (await onSave({ title, needsPhoto }))) {
          setTitle("");
          setNeedsPhoto(false);
        }
      }}
    >
      <label className="block text-sm font-medium text-gray-900">
        <span className="mb-1 block">{t("Was ist zu tun?")}</span>
        <input
          type="text"
          autoFocus
          value={title}
          maxLength={TASK_LIMITS.title}
          onChange={(event) => setTitle(event.target.value)}
          className={inputClasses}
        />
      </label>
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-900">
        <input
          type="checkbox"
          checked={needsPhoto}
          onChange={(event) => setNeedsPhoto(event.target.checked)}
          className="h-5 w-5 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
        />
        {t("Foto nötig")}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isSaving || !title.trim()}
          className={buttonClasses("primary")}
        >
          {submitLabel}
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t(task ? "Abbrechen" : "Fertig")}
        </button>
      </div>
    </form>
  );
};

/**
 * The tasks of a step, to tick. Shows nothing to people who may not see them:
 * the server then sends none (`canSeeStepTasks`).
 */
export const StepTasks = ({
  params: { id: submitId, stepId },
}: {
  params: { id: string; stepId: string };
}) => {
  const t = useT();
  const access = useAccess();
  const { data } = useGetStepQuery({ submitId, stepId });
  const [addTask, adding] = useAddTaskMutation();
  const [changeTask, changing] = useChangeTaskMutation();
  const [deleteTask, deleting] = useDeleteTaskMutation();
  const [isAdding, setIsAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const step = data?.data?.step as any;
  // Without the right the field is missing, not empty.
  if (!step || !Array.isArray(step.tasks)) return null;

  const tasks: TaskView[] = step.tasks;
  const mayEdit = access.contentCapabilities(step, "steps").edit;
  if (!tasks.length && !mayEdit) return null;

  const ref = { submitId, stepId };
  const run = async (
    action: Promise<{ data: unknown } | { error: unknown }>
  ): Promise<boolean> => {
    setProblem(null);
    const result = await action;
    if ("error" in result) {
      setProblem(answerText(result.error));
      return false;
    }
    return true;
  };
  const listInText = mayEdit
    ? tasksFromDescription(step.description).titles.length
    : 0;

  return (
    <section
      aria-labelledby="step-tasks"
      data-tour="step-tasks"
      className="mb-6"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3
          id="step-tasks"
          className="flex items-center gap-2 text-base font-semibold text-gray-900"
        >
          <ListChecks className="h-5 w-5 text-gray-500" aria-hidden="true" />
          {t("Aufgaben")}
        </h3>
        <p className="text-sm text-gray-600">
          {t(taskCountLabel(countTasks(tasks)))}
        </p>
      </div>
      {problem && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {t(problem)}
        </p>
      )}

      <ul className="divide-y divide-gray-100">
        {tasks.map((task, index) => (
          <li key={task.id} className="py-1">
            {editId === task.id ? (
              <TaskForm
                task={task}
                submitLabel={t("Speichern")}
                isSaving={changing.isLoading}
                onClose={() => setEditId(null)}
                onSave={async (change) => {
                  const saved = await run(
                    changeTask({ ...ref, taskId: task.id, change })
                  );
                  if (saved) setEditId(null);
                  return saved;
                }}
              />
            ) : (
              <>
                <div className="flex items-start gap-1">
                  <label className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-start gap-3 py-2">
                    <input
                      type="checkbox"
                      checked={task.done}
                      onChange={(event) =>
                        run(
                          changeTask({
                            ...ref,
                            taskId: task.id,
                            change: { done: event.target.checked },
                          })
                        )
                      }
                      className="h-6 w-6 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
                    />
                    <span className="min-w-0">
                      <span
                        className={`block break-words ${
                          task.done
                            ? "text-gray-500 line-through"
                            : "text-gray-900"
                        }`}
                      >
                        {task.title}
                      </span>
                      {(task.doneByName ||
                        (task.needsPhoto && !task.photos?.length)) && (
                        <span className="block text-xs text-gray-600">
                          {[
                            task.done && task.doneByName,
                            task.needsPhoto &&
                              !task.photos?.length &&
                              t("Foto fehlt noch"),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </span>
                  </label>
                  {mayEdit && (
                    <Menu>
                      <MenuButton
                        className={buttonClasses("quiet", "shrink-0 px-2.5")}
                      >
                        <MoreHorizontal
                          className="h-5 w-5"
                          aria-hidden="true"
                        />
                        <span className="sr-only">
                          {t(`Mehr zu „${task.title}“`)}
                        </span>
                      </MenuButton>
                      <MenuItems
                        anchor="bottom end"
                        className="z-50 mt-1 w-56 rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
                      >
                        <MenuItem>
                          <button
                            type="button"
                            className={itemClasses}
                            onClick={() => setEditId(task.id)}
                          >
                            {t("Ändern")}
                          </button>
                        </MenuItem>
                        {(["up", "down"] as const).map(
                          (move) =>
                            (move === "up"
                              ? index > 0
                              : index < tasks.length - 1) && (
                              <MenuItem key={move}>
                                <button
                                  type="button"
                                  className={itemClasses}
                                  onClick={() =>
                                    run(
                                      changeTask({
                                        ...ref,
                                        taskId: task.id,
                                        change: { move },
                                      })
                                    )
                                  }
                                >
                                  {t(
                                    move === "up" ? "Nach oben" : "Nach unten"
                                  )}
                                </button>
                              </MenuItem>
                            )
                        )}
                        <MenuItem>
                          <button
                            type="button"
                            className={`${itemClasses} !text-red-700`}
                            onClick={() => setDeleteId(task.id)}
                          >
                            {t("Löschen")}
                          </button>
                        </MenuItem>
                      </MenuItems>
                    </Menu>
                  )}
                </div>
                {(task.needsPhoto || task.photos?.length > 0) && (
                  <div className="pb-2 pl-9">
                    <PhotoStrip
                      submitId={submitId}
                      stepId={stepId}
                      photos={task.photos ?? []}
                      purpose="task"
                      urlOf={(filePath) =>
                        orderFileUrl({
                          submitId,
                          kind: "task",
                          itemId: stepId,
                          filePath,
                        })
                      }
                      compact={task.photos?.length > 0}
                      onAdd={(photo) =>
                        run(
                          changeTask({
                            ...ref,
                            taskId: task.id,
                            change: { photo },
                          })
                        )
                      }
                      onRemove={(filePath) =>
                        run(
                          changeTask({
                            ...ref,
                            taskId: task.id,
                            change: { removePhoto: filePath },
                          })
                        )
                      }
                    />
                  </div>
                )}
                <TaskOwnFields
                  submitId={submitId}
                  stepId={stepId}
                  taskId={task.id}
                />
                {deleteId === task.id && (
                  <div className="pb-2">
                    <ConfirmRow
                      question={t(
                        `„${task.title}“ löschen?${task.photos?.length ? " Die Fotos verschwinden aus dem Schritt." : ""}`
                      )}
                      yes={t("Ja, löschen")}
                      isDanger
                      isBusy={deleting.isLoading}
                      onNo={() => setDeleteId(null)}
                      onYes={async () => {
                        await run(deleteTask({ ...ref, taskId: task.id }));
                        setDeleteId(null);
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>

      {mayEdit && isAdding && (
        <TaskForm
          submitLabel={t("Hinzufügen")}
          isSaving={adding.isLoading}
          onClose={() => setIsAdding(false)}
          onSave={(input) => run(addTask({ ...ref, ...input }))}
        />
      )}
      {mayEdit && !isAdding && (
        <div className="mt-2 flex flex-wrap gap-2">
          {tasks.length < TASK_LIMITS.tasks && (
            <button
              type="button"
              onClick={() => setIsAdding(true)}
              className={buttonClasses("secondary")}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("Aufgabe hinzufügen")}
            </button>
          )}
          {listInText > 0 && (
            <button
              type="button"
              disabled={adding.isLoading}
              onClick={() => run(addTask({ ...ref, fromDescription: true }))}
              className={buttonClasses("quiet")}
            >
              {t("Liste in Aufgaben umwandeln")}
            </button>
          )}
        </div>
      )}
    </section>
  );
};

export default StepTasks;
