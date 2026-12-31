/**
 * Sends notifications to Android phones through Google (Firebase Cloud
 * Messaging, HTTP v1 with a service account). Only what Node brings along.
 * https://firebase.google.com/docs/cloud-messaging/send/v1-api
 */
import { sign } from "node:crypto";
import { collapseId, type SendResult } from "./apns";
import type { PushNotice } from "./notice";

const HOSTS = {
  token: "https://oauth2.googleapis.com/token",
  messages: "https://fcm.googleapis.com",
};
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
/** The app creates this channel, see MainActivity.kt. */
const CHANNEL = "projekte";
const MAX_WAIT_MS = 10_000;

/** The parts we need of the JSON file from the Firebase console. */
export interface FcmAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export function readFcmAccount(value: string): FcmAccount | null {
  try {
    const account = JSON.parse(value);
    const isComplete = ["project_id", "client_email", "private_key"].every(
      (name) => typeof account?.[name] === "string" && account[name]
    );
    return isComplete ? account : null;
  } catch {
    return null;
  }
}

const base64Json = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** Signed by the account; Google trades it for a token that lasts an hour. */
export function fcmAssertion(account: FcmAccount, now: number): string {
  const seconds = Math.floor(now / 1000);
  const content = `${base64Json({ alg: "RS256", typ: "JWT" })}.${base64Json({
    iss: account.client_email,
    scope: SCOPE,
    aud: HOSTS.token,
    iat: seconds,
    exp: seconds + 3600,
  })}`;
  const signature = sign("sha256", Buffer.from(content), account.private_key);
  return `${content}.${signature.toString("base64url")}`;
}

let current: { token: string; account: string; until: number } | null = null;

async function accessToken(
  account: FcmAccount,
  hosts: typeof HOSTS
): Promise<string> {
  const now = Date.now();
  if (current?.account === account.client_email && now < current.until) {
    return current.token;
  }
  const answer = await fetch(hosts.token, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: fcmAssertion(account, now),
    }),
    signal: AbortSignal.timeout(MAX_WAIT_MS),
  });
  if (!answer.ok) throw new Error(`Google token ${answer.status}`);
  const { access_token: token, expires_in: lasts } = await answer.json();
  current = {
    token,
    account: account.client_email,
    until: now + (Number(lasts) - 300) * 1000,
  };
  return token;
}

/** Google's word for a token that no longer exists or is not from us. */
function isGone(status: number, answer: any): boolean {
  const codes = (answer?.error?.details ?? []).map(
    (detail: any) => detail?.errorCode
  );
  return (
    codes.includes("UNREGISTERED") ||
    codes.includes("SENDER_ID_MISMATCH") ||
    status === 404
  );
}

/** Sends one notice to several phones. Never throws; results in order. */
export async function sendFcm(
  tokens: readonly string[],
  notice: PushNotice,
  account: FcmAccount,
  hosts: typeof HOSTS = HOSTS
): Promise<SendResult[]> {
  const sendTo = async (token: string, access: string): Promise<SendResult> => {
    const answer = await fetch(
      `${hosts.messages}/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: notice.title, body: notice.body },
            data: { link: notice.link },
            android: {
              priority: "HIGH",
              notification: {
                channel_id: CHANNEL,
                tag: collapseId(notice.link),
              },
            },
          },
        }),
        signal: AbortSignal.timeout(MAX_WAIT_MS),
      }
    );
    if (answer.ok) return "sent";
    if (isGone(answer.status, await answer.json().catch(() => null))) {
      return "gone";
    }
    console.error("FCM_FAILED", answer.status);
    return "failed";
  };

  try {
    const access = await accessToken(account, hosts);
    return await Promise.all(
      tokens.map((token) =>
        sendTo(token, access).catch((error): SendResult => {
          console.error("FCM_FAILED", (error as Error)?.message);
          return "failed";
        })
      )
    );
  } catch (error) {
    console.error("FCM_FAILED", (error as Error)?.message);
    return tokens.map(() => "failed");
  }
}
