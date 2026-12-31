import AppDevice, { type AppPlatform } from "../db/models/appDevice";
import { dbConnect } from "../db/utils/mongodb";

/** Old ones go when somebody has signed in on more phones than that. */
const MAX_PER_PERSON = 10;

/** As Apple (hex) and Google write them. */
const TOKEN = /^[A-Za-z0-9_:.-]{32,512}$/;

export const isDeviceToken = (value: unknown): value is string =>
  typeof value === "string" && TOKEN.test(value);

export const isAppPlatform = (value: unknown): value is AppPlatform =>
  value === "ios" || value === "android";

/** From now on this phone belongs to whoever is signed in on it. */
export async function saveDevice(input: {
  dbUserId: string;
  platform: AppPlatform;
  token: string;
}): Promise<void> {
  await dbConnect();
  const { token, dbUserId, platform } = input;
  await AppDevice.updateOne(
    { token },
    { $set: { dbUserId, platform, lastSeenAt: new Date() } },
    { upsert: true }
  );
  const old = await AppDevice.find({ dbUserId }, "_id")
    .sort({ lastSeenAt: -1 })
    .skip(MAX_PER_PERSON)
    .lean<{ _id: unknown }[]>();
  if (old.length) {
    await AppDevice.deleteMany({ _id: { $in: old.map(({ _id }) => _id) } });
  }
}

/**
 * After signing out. The phone names its own token, which nobody else knows;
 * that is why this works without a session.
 */
export async function forgetDevice(token: string): Promise<void> {
  await dbConnect();
  await AppDevice.deleteOne({ token });
}
