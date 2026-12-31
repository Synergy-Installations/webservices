/** Reads what was done for an Anfrage. Server only. */
import ExtraServiceModel, {
  ExtraServiceInterface,
} from "../db/models/extraService";
import Step from "../db/models/step";
import WorkTime, { WorkTimeInterface } from "../db/models/workTime";
import { readMaterialList } from "../material/materialListStore";
import type { ExtraService } from "./extraServices";
import type { StepTask } from "./stepTasks";
import { summarizeWork, WorkSummary } from "./workSummary";
import type { WorkTimeInput } from "./workTime";

export type WorkTimeEntry = WorkTimeInput & { _id: string; createdBy: string };

const NEWEST_FIRST = { day: -1, createdAt: -1 } as const;

export async function readExtraServices(
  submitId: string
): Promise<ExtraService[]> {
  const services = await ExtraServiceModel.find({ submitId })
    .sort(NEWEST_FIRST)
    .lean<ExtraServiceInterface[]>();
  return services.map((service) => ({
    _id: String(service._id),
    day: service.day,
    what: service.what,
    persons: service.persons,
    hours: service.hours,
    material: service.material ?? "",
    km: service.km ?? 0,
    performedBy: service.performedBy ?? "",
    photos: service.photos ?? [],
    createdBy: service.createdBy,
    state: service.state,
    reason: service.reason ?? "",
    price: service.price ?? null,
    sharedAt: service.sharedAt ?? null,
    confirmed: service.confirmed ?? null,
  }));
}

export async function readWorkTimes(
  submitId: string
): Promise<WorkTimeEntry[]> {
  const times = await WorkTime.find({ submitId })
    .sort(NEWEST_FIRST)
    .lean<WorkTimeInterface[]>();
  return times.map((time) => ({
    _id: String(time._id),
    day: time.day,
    persons: time.persons,
    names: time.names ?? "",
    from: time.from,
    to: time.to,
    breakMinutes: time.breakMinutes ?? 0,
    km: time.km ?? 0,
    note: time.note ?? "",
    createdBy: time.createdBy,
  }));
}

/**
 * Hours, km, extra work, tasks and used material of an Anfrage. Contains
 * prices: for the office only. Counts what is stored, whether or not the
 * functions are switched on right now.
 */
export async function workSummary(submitId: string): Promise<WorkSummary> {
  const [times, services, steps, material] = await Promise.all([
    readWorkTimes(submitId),
    readExtraServices(submitId),
    Step.find({ submitId }, "tasks").lean<{ tasks?: StepTask[] }[]>(),
    readMaterialList(submitId),
  ]);
  return summarizeWork({ times, services, steps, material });
}
