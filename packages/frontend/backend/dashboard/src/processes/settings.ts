/** The switches and limits of „Abläufe“, and the processes. Server only. */
import { loadSetup } from "../builder/setupStore";
import { readFeatures } from "../platform/featureStore";
import type { Process } from "./process";

export interface ProcessSettings {
  isOn: boolean;
  /** „Alle Abläufe anhalten“ */
  isPaused: boolean;
  /** Days of waiting are over at this hour. */
  hour: number;
  /** So many at once. */
  running: number;
  /** So many blocks that do something. */
  perDay: number;
  processes: Process[];
  hasAssistant: boolean;
  dollarsPerRun: number;
  dollarsPerMonth: number;
}

export async function processSettings(): Promise<ProcessSettings> {
  const [features, { isPaused, processes }] = await Promise.all([
    readFeatures(),
    loadSetup("processes"),
  ]);
  const own = features.processes.config as {
    hour: number;
    running: number;
    perDay: number;
  };
  const assistant = features.processAssistant.config as {
    dollarsPerRun: number;
    dollarsPerMonth: number;
  };
  return {
    isOn: features.processes.active,
    isPaused,
    processes,
    hour: own.hour,
    running: own.running,
    perDay: own.perDay,
    hasAssistant: features.processes.active && features.processAssistant.active,
    dollarsPerRun: assistant.dollarsPerRun,
    dollarsPerMonth: assistant.dollarsPerMonth,
  };
}
