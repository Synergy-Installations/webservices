/**
 * Sends notifications to iPhones through Apple (APNs, HTTP/2 with a signing
 * key). Only what Node brings along.
 * https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns
 */
import { createHash, sign } from "node:crypto";
import {
  connect,
  constants,
  type ClientHttp2Session,
  type IncomingHttpHeaders,
} from "node:http2";
import type { PushNotice } from "./notice";

/** Identifier of the app, see apps/app/src-tauri/tauri.conf.json. */
const APP_ID = "cc.synergie.montagen";
const HOSTS = {
  store: "https://api.push.apple.com",
  /** Apps installed from Xcode. */
  development: "https://api.sandbox.push.apple.com",
};
/** Apple wants a new one at least every hour, at most every 20 minutes. */
const TOKEN_LASTS_MS = 45 * 60_000;
const MAX_WAIT_MS = 10_000;
/** A phone that is off gets it for so long. */
const KEEP_SECONDS = 24 * 60 * 60;

export interface ApnsKey {
  /** Content of the .p8 file. */
  key: string;
  keyId: string;
  teamId: string;
}

/** "gone": the app was removed or the token never was one of ours. */
export type SendResult = "sent" | "gone" | "failed";

const base64Json = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** The key as Vercel stores it: line breaks may have become „\n“. */
export const readPem = (value: string): string =>
  value.replace(/\\n/g, "\n").trim();

export function apnsToken(
  { key, keyId, teamId }: ApnsKey,
  now: number
): string {
  const content = `${base64Json({ alg: "ES256", kid: keyId })}.${base64Json({
    iss: teamId,
    iat: Math.floor(now / 1000),
  })}`;
  const signature = sign("sha256", Buffer.from(content), {
    key: readPem(key),
    dsaEncoding: "ieee-p1363",
  });
  return `${content}.${signature.toString("base64url")}`;
}

let current: { token: string; keyId: string; madeAt: number } | null = null;

function tokenFor(key: ApnsKey, now = Date.now()): string {
  if (
    !current ||
    current.keyId !== key.keyId ||
    now - current.madeAt > TOKEN_LASTS_MS
  ) {
    current = { token: apnsToken(key, now), keyId: key.keyId, madeAt: now };
  }
  return current.token;
}

/** A newer notification for the same page takes the place of the older one. */
export const collapseId = (link: string): string =>
  createHash("sha256").update(link).digest("base64url").slice(0, 32);

function post(
  session: ClientHttp2Session,
  headers: Record<string, string>,
  body: string
): Promise<{ status: number; reason: string }> {
  return new Promise((resolve, reject) => {
    const request = session.request(headers);
    let status = 0;
    let answer = "";
    request.setTimeout(MAX_WAIT_MS, () => {
      request.close(constants.NGHTTP2_CANCEL);
      reject(new Error("APNs does not answer"));
    });
    request.on("response", (received: IncomingHttpHeaders) => {
      status = Number(received[":status"]);
    });
    request.setEncoding("utf8");
    request.on("data", (part: string) => (answer += part));
    request.on("error", reject);
    request.on("end", () => {
      let reason = "";
      try {
        reason = JSON.parse(answer).reason ?? "";
      } catch {
        // Nothing to say: it was sent.
      }
      resolve({ status, reason });
    });
    request.end(body);
  });
}

/**
 * Sends one notice to several phones over one connection. Never throws. The
 * order of the results is the order of the tokens.
 */
export async function sendApns(
  tokens: readonly string[],
  notice: PushNotice,
  key: ApnsKey,
  hosts: typeof HOSTS = HOSTS
): Promise<SendResult[]> {
  const sessions = new Map<string, ClientHttp2Session>();
  const sessionFor = (host: string) => {
    const existing = sessions.get(host);
    if (existing && !existing.closed && !existing.destroyed) return existing;
    const session = connect(host);
    // Each request reports the failure itself.
    session.on("error", () => undefined);
    sessions.set(host, session);
    return session;
  };
  const body = JSON.stringify({
    aps: {
      alert: { title: notice.title, body: notice.body },
      sound: "default",
    },
    link: notice.link,
  });

  const sendTo = async (token: string, host: string): Promise<SendResult> => {
    const { status, reason } = await post(
      sessionFor(host),
      {
        ":method": "POST",
        ":path": `/3/device/${encodeURIComponent(token)}`,
        authorization: `bearer ${tokenFor(key)}`,
        "apns-topic": APP_ID,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + KEEP_SECONDS),
        "apns-collapse-id": collapseId(notice.link),
        "content-type": "application/json",
      },
      body
    );
    if (status === 200) return "sent";
    if (reason === "BadDeviceToken") {
      // The other kind of token: an app installed while developing.
      return host === hosts.store ? sendTo(token, hosts.development) : "gone";
    }
    if (status === 410 || reason === "DeviceTokenNotForTopic") return "gone";
    console.error("APNS_FAILED", status, reason);
    return "failed";
  };

  try {
    return await Promise.all(
      tokens.map((token) =>
        sendTo(token, hosts.store).catch((error): SendResult => {
          console.error("APNS_FAILED", (error as Error)?.message);
          return "failed";
        })
      )
    );
  } finally {
    sessions.forEach((session) => session.close());
  }
}
