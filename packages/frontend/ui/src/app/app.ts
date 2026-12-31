/**
 * The dashboard inside the app „Synergie Montagen“ (apps/app). In a normal
 * browser `appInfo` is empty and nothing in this folder does anything.
 */
import { addPluginListener, invoke } from "@tauri-apps/api/core";

export interface AppInfo {
  platform: "ios" | "android" | "macos" | "windows" | "linux";
  version: string;
}

declare global {
  interface Window {
    /** Set by the app before the page starts. */
    readonly __SYNERGIE_APP__?: AppInfo;
  }
}

export const appInfo = (): AppInfo | undefined =>
  typeof window === "undefined" ? undefined : window.__SYNERGIE_APP__;

export const isInApp = (): boolean => !!appInfo();

export const isPhoneApp = (): boolean =>
  ["ios", "android"].includes(appInfo()?.platform ?? "");

/* ------------------------------------------------------------- sign-in -- */

/** Opens the browser; "closed" if the person is back already (iPhone). */
export const startSignIn = () => invoke<"open" | "closed">("login_start");

/** What the browser sent back, once; `null` if there is nothing. */
export const takeSignIn = () =>
  invoke<{ code: string; verifier: string } | null>("login_take");

/** Runs when there may be something to take. */
export function onSignIn(listener: () => void): () => void {
  window.addEventListener("synergie:login", listener);
  return () => window.removeEventListener("synergie:login", listener);
}

/* --------------------------------------------------------------- files -- */

/** Without the "data:" in front: the app needs only the content. */
const base64Of = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const withFile =
  (command: "file_open" | "file_save" | "file_share") =>
  async (file: Blob, name: string): Promise<void> => {
    const content = await base64Of(file);
    const mime = file.type.split(";")[0] || "application/octet-stream";
    await invoke(command, { file: { name, mime, content } });
  };

/** Shows a PDF or picture; what a device cannot show it saves. */
export const openInApp = withFile("file_open");
/** Asks where to keep the file; on a computer it goes to the downloads. */
export const saveInApp = withFile("file_save");
/** Mail, messenger, print … */
export const shareInApp = withFile("file_share");

/* ------------------------------------------------------- notifications -- */

export interface PushState {
  permission: "granted" | "denied" | "prompt" | "prompt-with-rationale";
  /** Whether this app and device can show any at all. */
  isAvailable: boolean;
}

export type PushRegistration =
  /** A phone: messages come from outside to this token. */
  | { status: "registered"; platform: "ios" | "android"; token: string }
  /** A computer: the page shows them itself, see `showNotice`. */
  | { status: "local" }
  | { status: "denied" }
  | { status: "unavailable"; reason: string };

export const pushState = () => invoke<PushState>("push_state");

/** Asks the person if nobody has asked yet. */
export const registerPush = () => invoke<PushRegistration>("push_register");

/** On a computer; a click opens `link`, a path in the dashboard. */
export const showNotice = (notice: {
  title: string;
  body: string;
  link: string;
}) => invoke("notice_show", { notice });

/** The number on the icon; 0 takes it away. */
export const setBadge = (count: number) => invoke("badge_set", { count });

/**
 * Tells which path a notification on the phone leads to when it is tapped,
 * also the one that started the app. Computers open the page themselves.
 */
export async function onNoticeTapped(
  listener: (link: string) => void
): Promise<() => void> {
  const registered = await addPluginListener<{ data?: { link?: string } }>(
    "notifications",
    "notificationClicked",
    ({ data }) => {
      if (data?.link) listener(data.link);
    }
  );
  await invoke("plugin:notifications|set_click_listener_active", {
    active: true,
  });
  return () => void registered.unregister();
}
