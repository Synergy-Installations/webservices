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
import { useT } from "../shared/language/useT";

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
  const t = useT();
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
    names[task.assigneeId] ??= task.assigneeName ?? t("Unbekannt");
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
        label={t("Was ist zu tun?")}
        value={input.title}
        error={t(errors.title)}
        autoFocus={!task}
        onChange={(title) => set({ title })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t("Wer kümmert sich?")}
          empty={t("Noch niemand")}
          options={names}
          value={input.assigneeId ?? ""}
          error={t(errors.assigneeId)}
          onChange={(id) => set({ assigneeId: id || null })}
        />
        <TextField
          label={t("Bis wann?")}
          type="date"
          value={input.dueDate ?? ""}
          error={t(errors.dueDate)}
          onChange={(day) => set({ dueDate: day || null })}
        />
      </div>
      {!submitId && (
        <ProjectPicker
          label={t("Zu welcher Anfrage? (wenn es eine gibt)")}
          value={input.submitId}
          error={t(errors.submitId)}
          onChange={(id) => set({ submitId: id })}
        />
      )}
      <SelectField
        label={t("Wiederholen")}
        empty={t("Nein")}
        options={t.all(TASK_REPEATS)}
        value={input.repeat ?? ""}
        help={t(
          input.repeat
            ? "Ist sie erledigt, kommt die nächste von selbst."
            : undefined
        )}
        onChange={(repeat) =>
          set({ repeat: (repeat || null) as TaskInput["repeat"] })
        }
      />
      <TextField
        label={t("Notiz")}
        rows={3}
        value={input.note}
        error={t(errors.note)}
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
      <ProblemText>{t(problem?.message)}</ProblemText>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={isBusy}
          className={buttonClasses("primary")}
        >
          {t(
            isBusy
              ? "Wird gespeichert…"
              : task
                ? "Speichern"
                : "Aufgabe hinzufügen"
          )}
        </button>
        <ActionButton variant="quiet" onClick={onDone}>
          {t("Abbrechen")}
        </ActionButton>
        {task && !isAsking && (
          <ActionButton variant="quiet" onClick={() => setIsAsking(true)}>
            {t("Löschen")}
          </ActionButton>
        )}
      </div>
      {task && isAsking && (
        <Question
          confirm={t("Ja, löschen")}
          isBusy={removing.isLoading}
          onCancel={() => setIsAsking(false)}
          onConfirm={async () => {
            const answer = await remove(task.id);
            if ("error" in answer) setProblem(problemOf(answer.error));
            else onDone();
          }}
        >
          {t("Diese Aufgabe löschen? Das lässt sich nicht zurücknehmen.")}
        </Question>
      )}
    </form>
  );
};
