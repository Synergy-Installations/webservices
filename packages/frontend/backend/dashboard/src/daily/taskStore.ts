/** „Alle Aufgaben“ in the database. In the company of the frame. Server only. */
import { Types } from "mongoose";
import {
  type AccessContext,
  canReadAllSubmitContent,
  canSeeStepTasks,
  isOfficeStaff,
  isSubmitOwner,
  type MemberAccessShape,
  readableContentFilter,
} from "../auth/access";
import {
  personLabel,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "../auth/invitations";
import StepModel from "../db/models/step";
import SubmitModel, { NOT_SAMPLE } from "../db/models/submit";
import TaskModel, { type TaskInterface } from "../db/models/task";
import UserModel from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { dayAfter } from "../offers/offer";
import { doneStepIds, type OrderedStep } from "../orders/stepDue";
import type { StepTask } from "../orders/stepTasks";
import { isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import {
  canEditTask,
  canSeeTask,
  canTickTask,
  DONE_DAYS,
  type DueFilter,
  nextDueDate,
  sortTaskRows,
  TASK_LIST_LIMIT,
  type TaskFilters,
  type TaskInput,
  taskKeys,
  type TaskRow,
  type TaskState,
} from "./tasks";

const toObjectId = (id: string) => new Types.ObjectId(id);
const idOrNull = (id: string | null) => (id ? toObjectId(id) : null);
const iso = (at: Date | string | null | undefined): string | null =>
  at ? new Date(at).toISOString() : null;

export interface TaskViewer {
  ctx: AccessContext;
  /** Mongo filter for the Anfragen the person may read; {}: all. */
  readable: Record<string, unknown>;
  /** Verified addresses only. */
  getEmailAddresses: () => Promise<string[]>;
}

const dueClause = (due: DueFilter, today: string): object => {
  if (due === "any") return {};
  if (due === "none") return { dueDate: null };
  if (due === "overdue") return { dueDate: { $ne: null, $lt: today } };
  return {
    dueDate: { $ne: null, $lte: due === "today" ? today : dayAfter(today, 7) },
  };
};

interface Project {
  _id: unknown;
  title?: string | null;
  data?: unknown;
  manual?: unknown;
  emailAddress?: string;
  currentStepId?: unknown;
}

/** Everything the list shows, for this person. */
export async function listTasks(
  viewer: TaskViewer,
  filters: TaskFilters,
  /** Only those of one Anfrage. */
  submitId: string | null = null,
  now: Date = new Date()
): Promise<{ rows: TaskRow[]; hasMore: boolean }> {
  await dbConnect();
  const today = todayInVienna(now);
  const doneSince = new Date(now.getTime() - DONE_DAYS * 86_400_000);
  const seesAll = !Object.keys(viewer.readable).length;
  const readable = submitId
    ? { $and: [viewer.readable, { _id: submitId }] }
    : viewer.readable;
  const readableIds =
    seesAll && !submitId ? null : await SubmitModel.distinct("_id", readable);
  const scope = { viewer, filters, submitId, today, doneSince, readableIds };
  const [tasks, steps] = await Promise.all([freeTasks(scope), stepRows(scope)]);
  const rows = await withNames([...tasks, ...steps], viewer);
  const sorted = sortTaskRows(rows);
  return {
    rows: sorted.slice(0, TASK_LIST_LIMIT),
    hasMore: sorted.length > TASK_LIST_LIMIT,
  };
}

interface Scope {
  viewer: TaskViewer;
  filters: TaskFilters;
  submitId: string | null;
  today: string;
  doneSince: Date;
  readableIds: unknown[] | null;
}

/** A row before the names of people and projects are looked up. */
type RawRow = TaskRow & { project?: Project };

/** The rule of `canSeeTask` for the database. */
function visibleTasks(
  ctx: AccessContext,
  /** Null: every Anfrage. */
  readableIds: unknown[] | null
): Record<string, unknown> {
  const me = toObjectId(ctx.dbUserId);
  const visible: Record<string, unknown>[] = [
    { createdBy: me },
    { assigneeId: me },
  ];
  if (isOfficeStaff(ctx)) {
    visible.push(
      readableIds
        ? { submitId: { $in: readableIds } }
        : { submitId: { $ne: null } }
    );
  }
  if (canReadAllSubmitContent(ctx, "steps")) visible.push({ submitId: null });
  return { $or: visible };
}

/** For „Suche“: the newest with these words. */
export async function findTasks(
  viewer: TaskViewer,
  words: Record<string, unknown>
): Promise<TaskRow[]> {
  const readableIds = Object.keys(viewer.readable).length
    ? await SubmitModel.distinct("_id", viewer.readable)
    : null;
  const tasks = await TaskModel.find({
    $and: [visibleTasks(viewer.ctx, readableIds), words],
  })
    .limit(100)
    .lean<TaskInterface[]>();
  return withNames(
    tasks
      .sort(
        (a, b) =>
          Number(a.state === "done") - Number(b.state === "done") ||
          b.createdAt.getTime() - a.createdAt.getTime()
      )
      .map((task) => toRow(task, viewer.ctx)),
    viewer
  );
}

async function freeTasks({
  viewer: { ctx },
  filters,
  submitId,
  today,
  doneSince,
  readableIds,
}: Scope): Promise<RawRow[]> {
  const me = toObjectId(ctx.dbUserId);
  const who =
    filters.who === "all"
      ? {}
      : filters.who === "nobody"
        ? { assigneeId: null }
        : filters.who === "me"
          ? // What I wrote down for myself needs no responsible person.
            { $or: [{ assigneeId: me }, { assigneeId: null, createdBy: me }] }
          : { assigneeId: toObjectId(filters.who) };
  const project = submitId
    ? { submitId: toObjectId(submitId) }
    : filters.project === "any"
      ? {}
      : { submitId: filters.project === "with" ? { $ne: null } : null };
  const base = [visibleTasks(ctx, readableIds), who, project];
  const [open, done] = await Promise.all([
    TaskModel.find({
      state: { $in: ["open", "doing"] },
      $and: [...base, dueClause(filters.due, today)],
    })
      .sort({ dueDate: 1 })
      .limit(TASK_LIST_LIMIT + 1)
      .lean<TaskInterface[]>(),
    filters.done
      ? TaskModel.find({
          state: "done",
          doneAt: { $gte: doneSince },
          $and: base,
        })
          .sort({ doneAt: -1 })
          .limit(100)
          .lean<TaskInterface[]>()
      : [],
  ]);
  return [...open, ...done].map((task) => toRow(task, ctx));
}

const toRow = (task: TaskInterface, ctx: AccessContext): RawRow => ({
  key: `task:${task._id}`,
  kind: "task",
  id: String(task._id),
  taskId: null,
  title: task.title,
  note: task.note ?? "",
  submitId: task.submitId ? String(task.submitId) : null,
  projectName: null,
  stepTitle: null,
  assigneeId: task.assigneeId ? String(task.assigneeId) : null,
  assigneeName: null,
  dueDate: task.dueDate ?? null,
  repeat: task.repeat ?? null,
  state: task.state,
  photos: task.photos ?? [],
  acceptanceId: task.source ? String(task.source.id) : null,
  needsPhoto: false,
  mayEdit: canEditTask(ctx, task),
  mayTick: canTickTask(ctx, task),
  doneAt: iso(task.doneAt),
  revision: task.revision ?? 0,
});

type PlannedStep = OrderedStep & {
  title?: string;
  assigneeId?: unknown;
  dueDate?: string | null;
  members?: MemberAccessShape[];
  tasks?: StepTask[];
};

/**
 * The tasks of steps that are planned (a person or a date) or going on.
 * Steps that come much later without either would only fill the list.
 */
async function stepRows({
  viewer: { ctx, getEmailAddresses },
  filters,
  submitId,
  today,
  doneSince,
  readableIds,
}: Scope): Promise<RawRow[]> {
  if (filters.project === "without" && !submitId) return [];
  if (!(await isFeatureOn("stepTasks"))) return [];
  const { who } = filters;
  const isForPerson = who !== "all" && who !== "nobody";
  const current = isForPerson
    ? []
    : await SubmitModel.distinct("currentStepId", {
        currentStepId: { $ne: null },
        ...(readableIds ? { _id: { $in: readableIds } } : {}),
      });
  const wanted = isForPerson
    ? { assigneeId: toObjectId(who === "me" ? ctx.dbUserId : who) }
    : {
        ...(who === "nobody" ? { assigneeId: null } : {}),
        $or: [
          { _id: { $in: current } },
          { dueDate: { $ne: null } },
          ...(who === "all" ? [{ assigneeId: { $ne: null } }] : []),
        ],
      };
  const read = (dates: object) =>
    StepModel.find(
      {
        ...(readableIds ? { submitId: { $in: readableIds } } : {}),
        $and: [
          wanted,
          dueClause(filters.due, today),
          dates,
          canReadAllSubmitContent(ctx, "steps")
            ? {}
            : readableContentFilter(ctx, toObjectId),
        ],
      },
      "title submitId order assigneeId dueDate members tasks"
    )
      .sort({ dueDate: 1 })
      .limit(TASK_LIST_LIMIT + 1)
      .lean<PlannedStep[]>();
  // Those without a date would come first and take all the room.
  const steps = (
    await Promise.all([
      read({ dueDate: { $ne: null } }),
      read({ dueDate: null }),
    ])
  ).flat();
  if (!steps.length) return [];

  const submitIds = steps.map((step) => step.submitId);
  const [projects, order] = await Promise.all([
    SubmitModel.find(
      { _id: { $in: submitIds }, ...NOT_SAMPLE },
      `${SUBMIT_HEADING_FIELDS} currentStepId emailAddress`
    ).lean<Project[]>(),
    StepModel.find({ submitId: { $in: submitIds } }, "submitId order").lean<
      OrderedStep[]
    >(),
  ]);
  const byId = new Map(projects.map((entry) => [String(entry._id), entry]));
  const finished = doneStepIds(
    order,
    new Map(
      projects.map(({ _id, currentStepId }) => [
        String(_id),
        currentStepId ? String(currentStepId) : null,
      ])
    )
  );
  const rows: RawRow[] = [];
  for (const step of steps) {
    const project = byId.get(String(step.submitId));
    if (!project || finished.has(String(step._id))) continue;
    const isCustomer =
      !isOfficeStaff(ctx) && (await isSubmitOwner(project, getEmailAddresses));
    if (!canSeeStepTasks(ctx, step, isCustomer)) continue;
    rows.push(...rowsOfStep(step, project, filters.done ? doneSince : null));
  }
  return rows;
}

function rowsOfStep(
  step: PlannedStep,
  project: Project,
  doneSince: Date | null
): RawRow[] {
  const id = String(step._id);
  const stepTitle = step.title?.trim() || "Schritt ohne Titel";
  const base = {
    id,
    note: "",
    submitId: String(step.submitId),
    projectName: null,
    assigneeId: step.assigneeId ? String(step.assigneeId) : null,
    assigneeName: null,
    dueDate: step.dueDate ?? null,
    repeat: null,
    mayEdit: false,
    revision: 0,
    project,
  };
  const tasks = (step.tasks ?? []).filter(
    ({ done, doneAt }) =>
      !done || (doneSince && doneAt && new Date(doneAt) >= doneSince)
  );
  const rows = tasks.map(
    (task): RawRow => ({
      ...base,
      key: `step:${id}:${task.id}`,
      kind: "stepTask",
      taskId: task.id,
      title: task.title,
      stepTitle,
      state: task.done ? "done" : "open",
      photos: [],
      acceptanceId: null,
      needsPhoto: task.needsPhoto && !task.photos?.length,
      // Whoever sees the tasks of a step may tick them.
      mayTick: true,
      doneAt: iso(task.doneAt),
    })
  );
  if (rows.some(({ state }) => state === "open")) return rows;
  if (!base.assigneeId && !base.dueDate) return rows;
  // Planned, but without anything left to tick: the step itself.
  return [
    ...rows,
    {
      ...base,
      key: `step:${id}`,
      kind: "step",
      taskId: null,
      title: stepTitle,
      stepTitle: null,
      state: "open",
      photos: [],
      acceptanceId: null,
      needsPhoto: false,
      mayTick: false,
      doneAt: null,
    },
  ];
}

async function withNames(
  rows: RawRow[],
  { readable }: TaskViewer
): Promise<TaskRow[]> {
  const missing = rows.filter((row) => row.submitId && !row.project);
  const [people, projects] = await Promise.all([
    UserModel.find(
      { _id: { $in: rows.flatMap(({ assigneeId }) => assigneeId ?? []) } },
      "firstName lastName emailAddress"
    ).lean<{ _id: unknown; firstName?: string; lastName?: string }[]>(),
    missing.length
      ? SubmitModel.find(
          {
            $and: [
              { _id: { $in: missing.map((row) => row.submitId) } },
              readable,
            ],
          },
          SUBMIT_HEADING_FIELDS
        ).lean<Project[]>()
      : [],
  ]);
  const names = new Map(
    people.map((person) => [String(person._id), personLabel(person)])
  );
  const byId = new Map(projects.map((entry) => [String(entry._id), entry]));
  return rows.map(({ project, ...row }) => {
    const found = project ?? (row.submitId ? byId.get(row.submitId) : null);
    return {
      ...row,
      projectName: found ? submitHeading(found) : null,
      assigneeName: row.assigneeId ? (names.get(row.assigneeId) ?? null) : null,
    };
  });
}

// --- One task

export const findTask = async (id: string): Promise<TaskInterface | null> => {
  await dbConnect();
  return TaskModel.findById(id).lean<TaskInterface>();
};

/** Only if this person may see it; who asks for another one learns nothing. */
export async function openTask(
  viewer: TaskViewer,
  id: string
): Promise<TaskInterface | null> {
  const task = await findTask(id);
  if (!task) return null;
  const canReadProject =
    !!task.submitId &&
    !!(await SubmitModel.exists({
      $and: [{ _id: task.submitId }, viewer.readable],
    }));
  return canSeeTask(viewer.ctx, task, canReadProject) ? task : null;
}

const storedInput = (input: TaskInput) => ({
  ...input,
  submitId: idOrNull(input.submitId),
  assigneeId: idOrNull(input.assigneeId),
  ...taskKeys(input),
});

/** A series begins, goes on as before or ends. */
const seriesOf = (
  input: TaskInput,
  taskId: Types.ObjectId,
  before: Pick<TaskInterface, "seriesId" | "dayOfMonth" | "dueDate"> | null
) =>
  input.repeat && input.dueDate
    ? {
        seriesId: before?.seriesId ?? taskId,
        dayOfMonth:
          before?.dayOfMonth && before.dueDate === input.dueDate
            ? before.dayOfMonth
            : Number(input.dueDate.slice(8)),
      }
    : { seriesId: null, dayOfMonth: null };

export async function createTask(
  input: TaskInput,
  createdBy: string,
  more: Partial<Pick<TaskInterface, "photos" | "source">> = {},
  /** The same one when it is made again: then it is there already. */
  id?: string
): Promise<string> {
  await dbConnect();
  const _id = new Types.ObjectId(id);
  if (id && (await TaskModel.exists({ _id }))) return id;
  await TaskModel.create({
    _id,
    ...storedInput(input),
    ...seriesOf(input, _id, null),
    ...more,
    createdBy: toObjectId(createdBy),
  });
  return String(_id);
}

/** False: somebody else changed it meanwhile. */
export async function saveTask(
  task: TaskInterface,
  input: TaskInput,
  revision: number
): Promise<boolean> {
  const { matchedCount } = await TaskModel.updateOne(
    { _id: task._id, revision },
    {
      $set: { ...storedInput(input), ...seriesOf(input, task._id, task) },
      $inc: { revision: 1 },
    }
  );
  return matchedCount > 0;
}

/** Done with a rhythm: the next one comes at once. */
export async function setTaskState(
  task: TaskInterface,
  state: TaskState,
  by: string,
  now: Date = new Date()
): Promise<void> {
  if (task.state === state) return;
  await TaskModel.updateOne(
    { _id: task._id },
    {
      $set: {
        state,
        doneAt: state === "done" ? now : null,
        doneBy: state === "done" ? toObjectId(by) : null,
      },
      $inc: { revision: 1 },
    }
  );
  const { repeat, dueDate, seriesId } = task;
  if (state !== "done" || !repeat || !dueDate || !seriesId) return;
  const dayOfMonth = task.dayOfMonth ?? Number(dueDate.slice(8));
  try {
    await TaskModel.create({
      title: task.title,
      note: task.note,
      submitId: task.submitId,
      assigneeId: task.assigneeId,
      dueDate: nextDueDate({ dueDate, repeat, dayOfMonth }, todayInVienna(now)),
      repeat,
      seriesId,
      dayOfMonth,
      words: task.words,
      typoKeys: task.typoKeys,
      createdBy: task.createdBy,
    });
  } catch (error) {
    // Ticked before, taken back and ticked again: it is there already.
    if ((error as { code?: unknown }).code !== 11000) throw error;
  }
}

export async function deleteTask(id: string): Promise<void> {
  await TaskModel.deleteOne({ _id: id });
}

/** Open tasks of an Anfrage, for closing it. */
export const countOpenTasks = async (submitId: string): Promise<number> =>
  (await isFeatureOn("allTasks"))
    ? TaskModel.countDocuments({ submitId, state: { $ne: "done" } })
    : 0;

/** Somebody no longer works here or in this Anfrage. */
export async function dropTasksOf(
  userId: string,
  submitId?: string
): Promise<void> {
  await TaskModel.updateMany(
    {
      assigneeId: toObjectId(userId),
      state: { $ne: "done" },
      ...(submitId ? { submitId: toObjectId(submitId) } : {}),
    },
    { $set: { assigneeId: null } }
  );
}
