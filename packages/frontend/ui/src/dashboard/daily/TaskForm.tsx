"use client";

import {
  useCreateFreeTaskMutation,
  useDeleteFreeTaskMutation,
  useGetTaskPeopleQuery,
  useSaveFreeTaskMutation,
} from "@com.synergy/frontend-backend-dashboard/api/tasks";
import {
  EMPTY_TASK,
  TASK_REPEATS,
  type TaskInput,
  type TaskRow,
} from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { useState } from "react";
import {
  ActionButton,
  ProblemText,
  Question,
  SelectField,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { PhotoStrip } from "../orders/PhotoStrip";
import { buttonClasses } from "../shared/page/classes";
import { ProjectPicker } from "./ProjectPicker";

/** A new task, or one that is there. */
export const TaskForm = ({
  task,
  submitId,
  onDone,
}: {
  task?: TaskRow;
  /** New in this Anfrage: then nothing else can be chosen. */
  submitId?: string;
  onDone: () => void;
}) => {
  const [input, setInput] = useState<TaskInput>(() =>
    task
      ? {
          title: task.title,
          note: task.note,
          submitId: task.submitId,
          assigneeId: task.assigneeId,
          dueDate: task.dueDate,
          repeat: task.repeat,
        }
      : { ...EMPTY_TASK, submitId: submitId ?? null }
  );
  const set = (change: Partial<TaskInput>) =>
    setInput((before) => ({ ...before, ...change }));
  const people = useGetTaskPeopleQuery(input.submitId);
  const [create, creating] = useCreateFreeTaskMutation();
  const [save, saving] = useSaveFreeTaskMutation();
  const [remove, removing] = useDeleteFreeTaskMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<ReturnType<typeof problemOf> | null>(
    null
  );
  const isBusy = creating.isLoading || saving.isLoading;
  const names = Object.fromEntries(
    (people.data?.data.people ?? []).map(({ _id, name }) => [_id, name])
  );
  // Somebody who may no longer be chosen still stands there.
  if (task?.assigneeId && input.assigneeId === task.assigneeId) {
    names[task.assigneeId] ??= task.assigneeName ?? "Unbekannt";
  }
  const errors = problem?.fields ?? {};

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (isBusy) return;
        setProblem(null);
        const answer = task
          ? await save({ ...input, id: task.id, revision: task.revision })
          : await create(input);
        if ("error" in answer) setProblem(problemOf(answer.error));
        else onDone();
      }}
    >
      <TextField
        label="Was ist zu tun?"
        value={input.title}
        error={errors.title}
        autoFocus={!task}
        onChange={(title) => set({ title })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Wer kümmert sich?"
          empty="Noch niemand"
          options={names}
          value={input.assigneeId ?? ""}
          error={errors.assigneeId}
          onChange={(id) => set({ assigneeId: id || null })}
        />
        <TextField
          label="Bis wann?"
          type="date"
          value={input.dueDate ?? ""}
          error={errors.dueDate}
          onChange={(day) => set({ dueDate: day || null })}
        />
      </div>
      {!submitId && (
        <ProjectPicker
          label="Zu welcher Anfrage? (wenn es eine gibt)"
          value={input.submitId}
          error={errors.submitId}
          onChange={(id) => set({ submitId: id })}
        />
      )}
      <SelectField
        label="Wiederholen"
        empty="Nein"
        options={TASK_REPEATS}
        value={input.repeat ?? ""}
        help={
          input.repeat
            ? "Ist sie erledigt, kommt die nächste von selbst."
            : undefined
        }
        onChange={(repeat) =>
          set({ repeat: (repeat || null) as TaskInput["repeat"] })
        }
      />
      <TextField
        label="Notiz"
        rows={3}
        value={input.note}
        error={errors.note}
        onChange={(note) => set({ note })}
      />
      {task?.submitId && task.acceptanceId && (
        <PhotoStrip
          submitId={task.submitId}
          photos={task.photos}
          urlOf={(filePath) =>
            orderFileUrl({
              submitId: task.submitId!,
              kind: "acceptance",
              itemId: task.acceptanceId!,
              filePath,
            })
          }
        />
      )}
      <ProblemText>{problem?.message}</ProblemText>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={isBusy}
          className={buttonClasses("primary")}
        >
          {isBusy
            ? "Wird gespeichert…"
            : task
              ? "Speichern"
              : "Aufgabe hinzufügen"}
        </button>
        <ActionButton variant="quiet" onClick={onDone}>
          Abbrechen
        </ActionButton>
        {task && !isAsking && (
          <ActionButton variant="quiet" onClick={() => setIsAsking(true)}>
            Löschen
          </ActionButton>
        )}
      </div>
      {task && isAsking && (
        <Question
          confirm="Ja, löschen"
          isBusy={removing.isLoading}
          onCancel={() => setIsAsking(false)}
          onConfirm={async () => {
            const answer = await remove(task.id);
            if ("error" in answer) setProblem(problemOf(answer.error));
            else onDone();
          }}
        >
          Diese Aufgabe löschen? Das lässt sich nicht zurücknehmen.
        </Question>
      )}
    </form>
  );
};
