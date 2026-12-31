"use client";

import { useGetTasksQuery } from "@com.synergy/frontend-backend-dashboard/api/tasks";
import type { TaskRow } from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import { ListTodo, Plus } from "lucide-react";
import { useState } from "react";
import { SidePanel } from "../calendar/SidePanel";
import { ActionButton } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { TaskForm } from "./TaskForm";
import { TaskItem } from "./TaskItem";
import { useT } from "../shared/language/useT";

/** Tasks of an Anfrage that belong to no step. For the office. */
export const ProjectTasksCard = ({
  submitId,
  className = "",
}: {
  submitId: string;
  className?: string;
}) => {
  const t = useT();
  const { data } = useGetTasksQuery({
    who: "all",
    due: "any",
    project: "any",
    done: false,
    submitId,
  });
  const [open, setOpen] = useState<TaskRow | "new" | null>(null);
  if (!data) return null;
  const tasks = data.data.rows.filter(({ kind }) => kind === "task");
  return (
    <Card
      title={t("Aufgaben")}
      icon={ListTodo}
      className={className}
      action={
        <ActionButton
          variant="quiet"
          icon={Plus}
          onClick={() => setOpen("new")}
        >
          {t("Neu")}
        </ActionButton>
      }
    >
      {tasks.length ? (
        <ul className="-mx-3 -mt-2">
          {tasks.map((task) => (
            <li key={task.key}>
              <TaskItem task={task} hideProject onOpen={setOpen} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">
          {t("Nichts offen, was zu keinem Schritt gehört.")}
        </p>
      )}
      {open && (
        <SidePanel
          title={t(open === "new" ? "Neue Aufgabe" : "Aufgabe")}
          onClose={() => setOpen(null)}
          wide
        >
          <TaskForm
            task={open === "new" ? undefined : open}
            submitId={submitId}
            onDone={() => setOpen(null)}
          />
        </SidePanel>
      )}
    </Card>
  );
};
