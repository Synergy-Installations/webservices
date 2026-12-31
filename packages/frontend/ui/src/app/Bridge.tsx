"use client";

import { Bell, Loader2, RotateCw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useT } from "../dashboard/shared/language/useT";
import { buttonClasses, focusRing } from "../dashboard/shared/page/classes";
import { isPhoneApp, onNoticeTapped } from "./app";
import { dashboardPath } from "./links";
import { followLinks } from "./openLinks";
import { pullToRefresh } from "./pullToRefresh";
import { useNoticePermission, useUnreadInApp } from "./useAppNotices";

/** So long a failure stays on the screen. */
const SHOW_FAILURE_MS = 6000;

/** Files and links: see `followLinks`. Says that a file is on its way. */
const FileNote = () => {
  const t = useT();
  const [state, setState] = useState<"loading" | "done" | "failed">("done");
  useEffect(() => followLinks(setState), []);
  useEffect(() => {
    if (state !== "failed") return;
    const timer = setTimeout(() => setState("done"), SHOW_FAILURE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  if (state === "done") return null;
  return (
    <p
      role={state === "failed" ? "alert" : "status"}
      className="fixed inset-x-4 bottom-4 z-[60] mx-auto flex w-fit max-w-full items-center gap-2 rounded-lg bg-gray-900 px-4 py-3 text-sm text-white shadow-lg"
    >
      {state === "loading" && (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      )}
      {t(
        state === "loading"
          ? "Datei wird geladen …"
          : "Die Datei konnte nicht geladen werden. Bitte noch einmal versuchen."
      )}
    </p>
  );
};

/** The circle that comes down with the finger, only on phones. */
const PullToRefresh = () => {
  const [progress, setProgress] = useState(0);
  useEffect(() => (isPhoneApp() ? pullToRefresh(setProgress) : undefined), []);
  if (!progress) return null;
  return (
    <div
      aria-hidden="true"
      className="fixed left-1/2 top-2 z-[60] flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white shadow"
      style={{
        opacity: progress,
        transform: `translate(-50%, ${progress * 48}px) rotate(${progress * 270}deg)`,
      }}
    >
      <RotateCw
        className={`h-5 w-5 ${progress === 1 ? "text-cyan-700" : "text-gray-400"}`}
      />
    </div>
  );
};

/** Asks once, with a reason, before the phone asks in its own words. */
const Notices = () => {
  const t = useT();
  const { isAllowed, ask, later } = useNoticePermission();
  useUnreadInApp(isAllowed);

  const router = useRouter();
  const go = useRef(router.push);
  go.current = router.push;
  useEffect(() => {
    if (!isPhoneApp()) return;
    let isOver = false;
    let stop: (() => void) | undefined;
    onNoticeTapped((link) => {
      const path = dashboardPath(link, location.origin);
      if (path) go.current(path);
    })
      .then((end) => (isOver ? end() : (stop = end)))
      .catch((error) => console.error("App: notices", error));
    return () => {
      isOver = true;
      stop?.();
    };
  }, []);

  if (!ask) return null;
  return (
    <section
      aria-label={t("Mitteilungen")}
      // The assistant's button waits until this is answered, see
      // AssistantProvider. Below the open menu and above a notice of the company.
      data-app-question
      className="fixed inset-x-4 bottom-4 z-[35] mx-auto flex max-w-md items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-lg [body:has([data-bottom-notice])_&]:bottom-28"
    >
      <Bell
        className="mt-0.5 h-5 w-5 flex-none text-cyan-700"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-gray-800">
          {t(
            "Möchten Sie eine Mitteilung bekommen, wenn es etwas Neues in Ihren Projekten gibt?"
          )}
        </p>
        <button
          type="button"
          onClick={ask}
          className={buttonClasses("primary", "mt-3")}
        >
          {t("Mitteilungen einschalten")}
        </button>
      </div>
      <button
        type="button"
        onClick={later}
        className={`-m-2 flex h-11 w-11 flex-none items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 ${focusRing}`}
      >
        <X className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">{t("Nicht jetzt")}</span>
      </button>
    </section>
  );
};

/** See AppBridge.tsx. */
export const Bridge = () => (
  <>
    <PullToRefresh />
    <Notices />
    <FileNote />
  </>
);

export default Bridge;
