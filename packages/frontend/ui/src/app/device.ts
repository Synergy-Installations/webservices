import { registerPush, setBadge } from "./app";

/** The address of this phone as the server knows it, for signing out. */
const KEY = "synergie:app-device";

const send = (method: "PUT" | "DELETE", body: object) =>
  fetch("/api/app/devices", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** From now on this phone gets the notifications of the signed-in person. */
export async function registerDevice(): Promise<void> {
  const result = await registerPush();
  if (result.status !== "registered") return;
  const { platform, token } = result;
  // First: after a lost answer the server may know it already.
  localStorage.setItem(KEY, token);
  await send("PUT", { platform, token });
}

/** Nobody is signed in any more. Tries again next time without a network. */
export async function forgetDevice(): Promise<void> {
  await setBadge(0).catch(() => {});
  const token = localStorage.getItem(KEY);
  if (!token) return;
  const answer = await send("DELETE", { token });
  if (answer.ok) localStorage.removeItem(KEY);
}
