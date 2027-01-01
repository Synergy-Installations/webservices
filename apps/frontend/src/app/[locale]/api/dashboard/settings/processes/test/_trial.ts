import {
  parseProcessSetup,
  type Process,
  processErrors,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { NOT_CONFIRMED } from "@com.synergy/frontend-backend-dashboard/builder/rules";

/** Nothing goes out in a „Probelauf“, so nothing has to be confirmed yet. */
export function readTrial(
  value: unknown,
  others: readonly string[]
): { process: Process } | { errors: Record<string, string> } {
  const parsed = parseProcessSetup({
    processes: [
      isObject(value)
        ? { ...value, name: value.name || "Probe", isOn: false }
        : {},
    ],
  });
  if ("errors" in parsed) return parsed;
  const [process] = parsed.value.processes;
  const errors = Object.fromEntries(
    Object.entries(processErrors(process, [...others, process.id])).filter(
      ([, message]) => message !== NOT_CONFIRMED
    )
  );
  return Object.keys(errors).length ? { errors } : { process };
}
