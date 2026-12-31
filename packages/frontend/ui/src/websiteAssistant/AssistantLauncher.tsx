"use client";

import { usePathname } from "@com.synergy/frontend-shared-internationalization/routing";
import { clsx } from "clsx";
import { MessageCircleQuestion } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { type ComponentType, useEffect, useRef, useState } from "react";
import type { AssistantPanelProps } from "./AssistantPanel";

const WhatsappButton = dynamic(
  () => import("../landingPage/shared/whatsapp/WhatsappButton"),
  { ssr: false }
);

/** A slow answer must not leave the corner empty. */
const STATUS_MS = 4_000;

/**
 * Asks once, after the page has loaded, whether the assistant may answer.
 * Null until then. Without an answer it is the WhatsApp button.
 */
function useIsOpen(): [boolean | null, () => void] {
  const locale = useLocale();
  const [isOpen, setIsOpen] = useState<boolean | null>(null);

  useEffect(() => {
    let isGone = false;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      timer = setTimeout(() => abort.abort(), STATUS_MS);
      let open = false;
      try {
        const response = await fetch(
          `/${locale}/api/website-assistent/status`,
          { signal: abort.signal }
        );
        open = response.ok && (await response.json())?.open === true;
      } catch {
        // Then it is the WhatsApp button.
      }
      clearTimeout(timer);
      if (!isGone) setIsOpen(open);
    };
    const start = () => void ask();
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      isGone = true;
      clearTimeout(timer);
      window.removeEventListener("load", start);
      abort.abort();
    };
  }, [locale]);

  return [isOpen, () => setIsOpen(false)];
}

/**
 * Pages with questions to answer. On a phone the button stands below them
 * there instead of floating above „Weiter“.
 */
const QUESTION_PAGES = [
  "/contact-us-funnel",
  "/pv-konfigurator",
  "/energieberater",
];

/**
 * The corner at the bottom right of every page: the digital assistant, or the
 * WhatsApp button while it is switched off, used up or out of reach. The chat
 * itself is only loaded when somebody opens it.
 */
export const AssistantLauncher = () => {
  const t = useTranslations("LandingPage.Assistant");
  const pathname = usePathname();
  const [isAvailable, giveUp] = useIsOpen();
  const [isShown, setIsShown] = useState(false);
  const [Panel, setPanel] = useState<ComponentType<AssistantPanelProps> | null>(
    null
  );

  const button = useRef<HTMLButtonElement>(null);
  const wasShown = useRef(false);
  useEffect(() => {
    if (wasShown.current && !isShown) {
      button.current?.focus({ preventScroll: true });
    }
    wasShown.current = isShown;
  }, [isShown]);

  const open = async () => {
    setIsShown(true);
    if (Panel) return;
    try {
      const { AssistantPanel } = await import("./AssistantPanel");
      setPanel(() => AssistantPanel);
    } catch {
      setIsShown(false);
      giveUp();
    }
  };

  if (isAvailable === null) return null;
  if (!isAvailable) return <WhatsappButton />;

  const isLoading = isShown && !Panel;
  const isBelow = QUESTION_PAGES.some((page) => pathname.startsWith(page));
  return (
    <>
      {(!isShown || isLoading) && (
        <button
          ref={button}
          type="button"
          onClick={() => void open()}
          aria-label={t("launcher.open")}
          aria-haspopup="dialog"
          aria-busy={isLoading}
          className={clsx(
            "z-40 flex h-14 items-center gap-2 rounded-full bg-synergy-dark-grey px-4 font-bold text-white shadow-lg shadow-black/20 ring-2 ring-white/80 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue motion-reduce:transition-none",
            isBelow
              ? "mx-auto mb-10 sm:fixed sm:bottom-6 sm:right-6 sm:m-0"
              : "fixed bottom-4 right-4 sm:bottom-6 sm:right-6"
          )}
        >
          <MessageCircleQuestion
            aria-hidden
            className={clsx(
              "h-7 w-7 text-synergy-light-blue",
              isLoading && "motion-safe:animate-pulse"
            )}
          />
          {isLoading ? t("loading") : t("launcher.label")}
        </button>
      )}
      {Panel && <Panel isShown={isShown} onClose={() => setIsShown(false)} />}
    </>
  );
};

export default AssistantLauncher;
