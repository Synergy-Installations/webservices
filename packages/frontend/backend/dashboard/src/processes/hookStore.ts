/** Secret addresses and keys for other programs, in the database. Server only. */
import ProcessHook, {
  type ProcessHookInterface,
} from "../db/models/processHook";
import { acrossCompanies } from "../platform/companyContext";
import { addressHash, hookSecret, newNonce } from "./hookSecret";

type Kind = ProcessHookInterface["kind"];

const find = (kind: Kind, processId = "") =>
  ProcessHook.findOne({ kind, processId }).lean<ProcessHookInterface>();

/**
 * A new secret; the old one stops working at once. This is the only time it
 * can be read: later it is only worked out to compare.
 */
export async function renewHook(
  kind: Kind,
  processId: string,
  byUserId: string,
  now: Date = new Date()
): Promise<{ address: string; secret: string }> {
  const nonce = newNonce();
  const address = kind === "in" ? hookSecret("address", nonce) : "";
  const set = {
    nonce,
    addressHash: address && addressHash(address),
    createdBy: byUserId,
    createdAt: now,
    lastUsedAt: null,
  };
  const write = () =>
    ProcessHook.updateOne({ kind, processId }, { $set: set }, { upsert: true });
  await write().catch((error: { code?: number }) => {
    // Two at the same moment: the entry is there now.
    if (error?.code !== 11000) throw error;
    return write();
  });
  return { address, secret: hookSecret(kind, nonce) };
}

export const removeHook = (kind: Kind, processId = ""): Promise<unknown> =>
  ProcessHook.deleteOne({ kind, processId });

/** Those whose process is gone; nobody can call them any more. */
export const dropHooksExcept = (
  processIds: readonly string[]
): Promise<unknown> =>
  ProcessHook.deleteMany({ kind: "in", processId: { $nin: [...processIds] } });

export interface HookState {
  kind: Kind;
  processId: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** For the page: that there is one and since when, never the secret. */
export async function hookStates(): Promise<HookState[]> {
  const docs = await ProcessHook.find({}).lean<ProcessHookInterface[]>();
  return docs.map(({ kind, processId, createdAt, lastUsedAt }) => ({
    kind,
    processId,
    createdAt: new Date(createdAt).toISOString(),
    lastUsedAt: lastUsedAt ? new Date(lastUsedAt).toISOString() : null,
  }));
}

/** To sign what goes out; null: nobody has made a key yet. */
export async function outSecret(
  now: Date = new Date()
): Promise<string | null> {
  const hook = await find("out");
  if (!hook) return null;
  await ProcessHook.updateOne({ _id: hook._id }, { $set: { lastUsedAt: now } });
  return hookSecret("out", hook.nonce);
}

/** Which company and process an address belongs to. Without a company. */
export async function hookAt(
  address: string
): Promise<{ companyId: string; processId: string } | null> {
  if (!/^[\w-]{43}$/.test(address)) return null;
  const hook = await acrossCompanies("processHooks", () =>
    ProcessHook.findOne(
      { addressHash: addressHash(address), kind: "in" },
      "tenantId processId"
    ).lean<Pick<ProcessHookInterface, "tenantId" | "processId">>()
  );
  return hook && { companyId: hook.tenantId, processId: hook.processId };
}

/** Inside the company: the key a caller has to know. */
export async function inSecret(processId: string): Promise<string | null> {
  const hook = await find("in", processId);
  return hook && hookSecret("in", hook.nonce);
}

export const noteHookUsed = (
  processId: string,
  now: Date = new Date()
): Promise<unknown> =>
  ProcessHook.updateOne(
    { kind: "in", processId },
    { $set: { lastUsedAt: now } }
  );
