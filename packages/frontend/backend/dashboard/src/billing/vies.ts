/**
 * Asks VIES, the register of the EU, whether a UID exists. Server only. The
 * service is often busy: no answer is not a „no“, the daily run asks again.
 *
 * https://ec.europa.eu/taxation_customs/vies/#/technical-information
 */
import { isObject, readText } from "../platform/inputs";
import { needsUidCheck, NO_UID_CHECK, type UidCheck, vatPrefix } from "./vat";

const ADDRESS =
  "https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number";
const MAX_WAIT_MS = 8_000;

/** Reads an answer; null if VIES could not say. */
export function readViesAnswer(
  answer: unknown
): (Pick<UidCheck, "requestId" | "name"> & { valid: boolean }) | null {
  if (!isObject(answer)) return null;
  if (typeof answer.valid === "boolean") {
    // „---“: this country does not tell the name.
    const name = readText(answer.name).replace(/^-+$/, "").slice(0, 200);
    return {
      valid: answer.valid,
      requestId: readText(answer.requestIdentifier).slice(0, 60),
      name,
    };
  }
  const codes = Array.isArray(answer.errorWrappers)
    ? answer.errorWrappers.map((entry) =>
        isObject(entry) ? readText(entry.error) : ""
      )
    : [];
  // The number cannot exist. Everything else (busy, down) is no answer.
  return codes.includes("INVALID_INPUT")
    ? { valid: false, requestId: "", name: "" }
    : null;
}

export async function checkUid(
  country: string,
  uid: string,
  /** The own UID: only then VIES gives a number as proof. */
  ownUid: string,
  ask: typeof fetch = fetch,
  now: Date = new Date()
): Promise<UidCheck> {
  if (!needsUidCheck(country, uid)) return { ...NO_UID_CHECK, uid };
  const pending: UidCheck = { ...NO_UID_CHECK, uid, state: "pending" };
  const own = /^([A-Z]{2})([A-Z0-9]{2,12})$/.exec(ownUid);
  try {
    const response = await ask(ADDRESS, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        countryCode: vatPrefix(country),
        vatNumber: uid.slice(2),
        ...(own
          ? { requesterMemberStateCode: own[1], requesterNumber: own[2] }
          : {}),
      }),
      signal: AbortSignal.timeout(MAX_WAIT_MS),
      cache: "no-store",
    });
    const answer = readViesAnswer(await response.json());
    if (!answer) return pending;
    return {
      state: answer.valid ? "valid" : "invalid",
      uid,
      checkedAt: now.toISOString(),
      requestId: answer.requestId,
      name: answer.name,
    };
  } catch (error) {
    // Without the number: it belongs to the customer.
    console.error("VIES_NO_ANSWER", (error as Error | null)?.name);
    return pending;
  }
}
