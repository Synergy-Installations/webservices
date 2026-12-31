import { useCallback, useEffect, useRef, useState } from "react";
import { useGetUnreadMessagesQuery } from "@com.synergy/frontend-backend-dashboard/messageApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { inLanguage } from "@com.synergy/frontend-backend-dashboard/language/languages";
import { useLanguage, useT } from "../dashboard/shared/language/useT";
import { UNREAD_POLL_MS } from "../dashboard/messages/usePageVisible";
import { isPhoneApp, pushState, setBadge, showNotice } from "./app";
import { registerDevice } from "./device";
import { messageNotice, totalOf, type UnreadCounts } from "./notices";

/** When somebody said „Nicht jetzt“; asked again after a month. */
const LATER = "synergie:app-notices-later";
const ASK_AGAIN_MS = 30 * 24 * 60 * 60_000;
const isLater = () =>
  Date.now() - Number(localStorage.getItem(LATER) ?? 0) < ASK_AGAIN_MS;

const report = (error: unknown) => console.error("App: notices", error);

/**
 * May this device show notifications? `ask` is there as long as nobody has
 * said yes or no.
 */
export function useNoticePermission(): {
  isAllowed: boolean;
  ask?: () => void;
  later: () => void;
} {
  const isOn = useFeatures().isOn("appPush");
  const [state, setState] = useState<"unknown" | "open" | "allowed" | "no">(
    "unknown"
  );

  const read = useCallback(async () => {
    const { permission, isAvailable } = await pushState();
    if (!isAvailable || permission === "denied") return setState("no");
    if (permission === "granted") {
      setState("allowed");
      return registerDevice();
    }
    setState(isLater() ? "no" : "open");
  }, []);
  useEffect(() => {
    if (isOn) read().catch(report);
  }, [isOn, read]);

  return {
    isAllowed: isOn && state === "allowed",
    ask:
      isOn && state === "open"
        ? () => {
            setState("unknown");
            registerDevice()
              .then(pushState)
              // Closed without an answer: not again right away.
              .then(({ permission }) =>
                setState(permission === "granted" ? "allowed" : "no")
              )
              .catch(report);
          }
        : undefined,
    later: () => {
      localStorage.setItem(LATER, String(Date.now()));
      setState("no");
    },
  };
}

/**
 * The number on the icon and, on a computer, a notification about new
 * messages while the app is open in the background. Phones get theirs from
 * the server.
 */
export function useUnreadInApp(mayNotify: boolean): void {
  const t = useT();
  const language = useLanguage();
  const isOff = !useFeatures().isOn("unreadMessages");
  const isComputer = !isPhoneApp();
  const { data } = useGetUnreadMessagesQuery(undefined, {
    skip: isOff,
    // The dashboard itself stops asking when its window is covered.
    pollingInterval: isComputer && mayNotify ? UNREAD_POLL_MS : 0,
  });
  const counts = isOff ? undefined : (data?.data as UnreadCounts | undefined);
  const before = useRef<UnreadCounts | null>(null);

  const total = counts ? totalOf(counts) : 0;
  useEffect(() => {
    setBadge(total).catch(report);
  }, [total]);

  useEffect(() => {
    if (!counts) return;
    const notice = before.current && messageNotice(before.current, counts);
    before.current = counts;
    // Whoever looks at the dashboard sees the dots.
    if (notice && isComputer && mayNotify && !document.hasFocus()) {
      showNotice({
        title: t(notice.title),
        body: t(notice.body),
        link: inLanguage(notice.link, language),
      }).catch(report);
    }
  }, [counts, isComputer, language, mayNotify, t]);
}
