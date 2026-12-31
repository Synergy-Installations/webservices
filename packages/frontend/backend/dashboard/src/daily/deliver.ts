/**
 * The ways out of the dashboard for „Mitteilungen“: mail and the app. What is told to whom, and when, is decided in notify.ts;
 * here it only goes out. Server only.
 */
import User from "../db/models/user";
import { buildDashboardMail, typed } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { backgroundOrigin } from "../platform/companyIdentity";
import { appChannel } from "./appChannel";
import type { NoticeText } from "./notices";
import { asWritten, type Translate } from "../language/translate";

export interface Delivery {
  /** Mongo `User._id`. */
  userId: string;
  /** One, or several that were collected. Newest first. */
  notices: readonly (Pick<
    NoticeText,
    "occasion" | "text" | "path" | "phone"
  > & {
    projectName: string | null;
  })[];
}

/** Throws if it did not work. */
export type Channel = (delivery: Delivery) => Promise<void>;
export type ChannelKey = "email" | "app";

const SHOWN = 20;
const oneLine = (
  { text, projectName }: Delivery["notices"][number],
  t: Translate = asWritten
) => (projectName ? `${projectName}: ${t(text)}` : t(text));

const email: Channel = async ({ userId, notices }) => {
  const [first, ...others] = notices;
  if (!first) return;
  const user = await User.findById(
    userId,
    "emailAddress createdUserAuthId"
  ).lean<{ emailAddress?: string; createdUserAuthId?: string | null }>();
  // Without an account there are no Mitteilungen, only invitations.
  if (!user?.emailAddress || !user.createdUserAuthId) return;
  const rest = notices.length - SHOWN;
  const origin = await backgroundOrigin();
  await sendDashboardMail(
    user.emailAddress,
    buildDashboardMail(({ t }) => {
      const line = oneLine(first, t);
      return {
        subject: others.length
          ? `${notices.length} neue Mitteilungen`
          : typed(line.length > 120 ? `${line.slice(0, 119)} …` : line),
        paragraphs: others.length
          ? [
              "das ist neu:",
              typed(
                notices
                  .slice(0, SHOWN)
                  .map((notice) => `– ${oneLine(notice, t)}`)
                  .join("\n")
              ),
              ...(rest > 0 ? [`Und ${rest} weitere.`] : []),
            ]
          : [typed(line)],
        button: {
          label: "Im Dashboard ansehen",
          url: `${origin}/at-AT${
            others.length ? "/dashboard/mitteilungen" : first.path
          }`,
        },
        footer:
          "Worüber Sie eine E-Mail bekommen, stellen Sie im Dashboard unter „Persönliche Einstellungen“, „Mitteilungen“ ein.",
      };
    })
  );
};

const CHANNELS: Record<ChannelKey, Channel | null> = {
  email,
  app: appChannel,
};

/** False: this way does not exist or did not work. Never throws. */
export async function deliver(
  channel: ChannelKey,
  delivery: Delivery
): Promise<boolean> {
  try {
    const send = CHANNELS[channel];
    if (!send) return false;
    await send(delivery);
    return true;
  } catch (error) {
    // A mail that failed is in the Fehlerbericht already.
    console.error("NOTICE_NOT_DELIVERED", channel, error);
    return false;
  }
}
