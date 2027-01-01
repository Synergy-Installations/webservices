/**
 * Another program starts an „Ablauf“: everything about the public route
 * api/ablauf/[token]. Whoever knows the address and the key is let in; what
 * comes along is only material and never ends up in a text for customers.
 * Server only.
 */
import { randomUUID } from "node:crypto";
import { chain } from "../builder/chain";
import Submit from "../db/models/submit";
import { findCompany } from "../platform/companies";
import { runAsCompany } from "../platform/companyContext";
import { isFeatureOn } from "../platform/featureStore";
import { isDocumentId, isObject } from "../platform/inputs";
import { checkRateLimit } from "../rateLimit/checkRateLimit";
import { advance, chainKey, startRun } from "./engine";
import { conditionsApply, projectState } from "./facts";
import { HOOK_HEADERS, knowsSecret, mayHaveHooks } from "./hookSecret";
import { hookAt, inSecret, noteHookUsed } from "./hookStore";
import { stableId } from "./origin";
import { hasProject, inputsFrom } from "./process";
import { findRun } from "./runStore";
import { processSettings } from "./settings";

export const MAX_HOOK_BYTES = 64 * 1024;
/** The other program waits; the rest follows. */
const WORK_MS = 6_000;

export interface HookAnswer {
  status: 200 | 202 | 400 | 401 | 404 | 409 | 413 | 422 | 429;
  body: Record<string, unknown>;
  /** With 429: try again after so many seconds. */
  retryAfter?: number;
}
const no = (status: HookAnswer["status"], error: string): HookAnswer => ({
  status,
  body: { success: false, error },
});
/** The same for everything that is not there, so nobody can find out. */
const NOT_HERE = no(404, "Not found");

export async function receiveHook(
  address: string,
  headers: Headers,
  text: string,
  now: Date = new Date()
): Promise<HookAnswer> {
  if (Buffer.byteLength(text) > MAX_HOOK_BYTES) {
    return no(413, "Höchstens 64 KB.");
  }
  if (!mayHaveHooks()) return NOT_HERE;
  const hook = await hookAt(address);
  const company = hook && (await findCompany(hook.companyId));
  if (!hook || company?.state !== "active") return NOT_HERE;
  return runAsCompany(company.id, () =>
    inCompany(hook.processId, headers, text, now)
  );
}

async function inCompany(
  processId: string,
  headers: Headers,
  text: string,
  now: Date
): Promise<HookAnswer> {
  // Before the key is looked at: nobody tries out many of them.
  const limit = await checkRateLimit("process-hook", headers);
  if (!limit.allowed) {
    return {
      ...no(429, "Zu viele Nachrichten. Bitte später noch einmal."),
      retryAfter: limit.retryAfterSeconds,
    };
  }
  const secret = await inSecret(processId);
  if (!secret || !(await isFeatureOn("processWebhooks"))) return NOT_HERE;
  if (!knowsSecret(headers, secret, text, now)) {
    return no(401, "Schlüssel oder Signatur stimmt nicht.");
  }
  const settings = await processSettings();
  const process = settings.processes.find(({ id }) => id === processId);
  if (!process?.isOn || process.trigger.kind !== "webhook" || !settings.isOn) {
    return no(409, "Dieser Ablauf ist ausgeschaltet.");
  }
  if (settings.isPaused) return no(409, "Alle Abläufe sind angehalten.");
  let body: unknown;
  try {
    body = text.trim() ? JSON.parse(text) : {};
  } catch {
    return no(400, "Bitte JSON senden.");
  }
  await noteHookUsed(processId, now);

  let submitId: string | null = null;
  let isAfterClosing = false;
  if (hasProject(process.trigger)) {
    // Only a name until this company has such a project.
    const asked = isObject(body) ? body.projekt : null;
    const project =
      isDocumentId(asked) && (await Submit.exists({ _id: asked }))
        ? await projectState(asked)
        : null;
    if (!project || project.isSample) {
      return no(422, "„projekt“ fehlt, oder dieses Projekt gibt es nicht.");
    }
    submitId = asked as string;
    isAfterClosing = project.isClosed;
  }
  const inputs = inputsFrom(process, body);
  const applies = await conditionsApply(process.conditions, submitId, {
    results: {},
    event: null,
    inputs,
  });
  if (!applies) {
    return { status: 200, body: { success: true, gestartet: false } };
  }
  // The same message twice is one: by its own id, else by its signature.
  const id = headers.get(HOOK_HEADERS.id)?.trim();
  const mark = id || headers.get(HOOK_HEADERS.signature) || randomUUID();
  const runId = await chain.run(await chainBehind(id), () =>
    startRun(
      {
        process,
        occasion: `hook:${stableId(processId, mark)}`,
        submitId,
        inputs,
        isAfterClosing,
        now,
      },
      settings
    )
  );
  if (runId) await advance(runId, { until: Date.now() + WORK_MS });
  return { status: 202, body: { success: true, gestartet: !!runId } };
}

/**
 * A message that one of our own processes has sent: then this one comes
 * after it, and the chain counts on.
 */
async function chainBehind(id: string | undefined): Promise<string[]> {
  const [, runId] = /^([a-f0-9]{24})-/.exec(id ?? "") ?? [];
  const run = runId ? await findRun(runId) : null;
  return run ? [...run.chain, chainKey(run.processId)] : [];
}
