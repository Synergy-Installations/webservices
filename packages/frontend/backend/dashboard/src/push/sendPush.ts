import AppDevice, { type AppPlatform } from "../db/models/appDevice";
import { isFeatureOn } from "../platform/featureStore";
import { timeLimit } from "../platform/timeLimit";
import { type ApnsKey, sendApns, type SendResult } from "./apns";
import { readFcmAccount, sendFcm } from "./fcm";
import type { PushNotice } from "./notice";

/** So many phones per notification; a project has far fewer people. */
const MAX_DEVICES = 300;
/** Nobody waits longer for their own click because of a notification. */
const MAX_WAIT_MS = 12_000;

/** Apple's key, if all of it is set. */
function apnsKey(): ApnsKey | null {
  const {
    APNS_KEY: key,
    APNS_KEY_ID: keyId,
    APPLE_TEAM_ID: teamId,
  } = process.env;
  return key && keyId && teamId ? { key, keyId, teamId } : null;
}

const fcmAccount = () => readFcmAccount(process.env.FCM_SERVICE_ACCOUNT ?? "");

/** Is it switched on, and is there a key for at least one kind of phone? */
export const mayPush = async (): Promise<boolean> =>
  (!!apnsKey() || !!fcmAccount()) && (await isFeatureOn("appPush"));

type Send = (tokens: string[]) => Promise<SendResult[]>;

function senders(notice: PushNotice): Partial<Record<AppPlatform, Send>> {
  const apple = apnsKey();
  const google = fcmAccount();
  return {
    ...(apple && { ios: (tokens) => sendApns(tokens, notice, apple) }),
    ...(google && { android: (tokens) => sendFcm(tokens, notice, google) }),
  };
}

/**
 * Notifies the phones of some people. The caller has checked that they may
 * read what it is about. Does nothing while the function is off or no key is
 * set, and never throws: it only comes on top of what was done.
 */
export async function sendPush(
  dbUserIds: readonly string[],
  notice: PushNotice
): Promise<void> {
  try {
    if (!dbUserIds.length || !(await mayPush())) return;
    const byPlatform = senders(notice);
    const platforms = Object.keys(byPlatform) as AppPlatform[];

    const devices = await AppDevice.find(
      { dbUserId: { $in: dbUserIds }, platform: { $in: platforms } },
      "platform token"
    )
      .limit(MAX_DEVICES)
      .lean<{ platform: AppPlatform; token: string }[]>();

    const within = timeLimit(MAX_WAIT_MS);
    const gone: string[] = [];
    await Promise.all(
      platforms.map(async (platform) => {
        const tokens = devices
          .filter((device) => device.platform === platform)
          .map((device) => device.token);
        if (!tokens.length) return;
        const results = await within(() => byPlatform[platform]!(tokens));
        gone.push(...tokens.filter((_, index) => results[index] === "gone"));
      })
    );
    if (gone.length) await AppDevice.deleteMany({ token: { $in: gone } });
  } catch (error) {
    console.error("PUSH_FAILED", (error as Error)?.message);
  }
}
