"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { clsx } from "clsx";
import { RotateCcw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { WHATSAPP_LINK } from "@com.synergy/frontend-backend-dashboard/websiteAssistant/cards";
import { AssistantInput } from "../assistant/AssistantInput";
import { AssistantMessages } from "../assistant/AssistantMessages";
import {
  type AssistantClasses,
  type AssistantTexts,
  ENGLISH,
  GERMAN,
} from "../assistant/look";
import {
  type AssistantMessage,
  useAssistant,
  visitorTransport,
} from "../assistant/useAssistant";
import { inputClass } from "../pvConfigurator/fields";
import { WebsiteCardView } from "./cards";

export interface AssistantPanelProps {
  /** Closing only hides it, so that the conversation stays. */
  isShown: boolean;
  onClose: () => void;
}

/** What the server takes (VISITOR_LIMITS). */
const MAX_QUESTION = 1_000;

/** The kind of card with fields to fill in (readCard). */
const FORM = "request";
/** So much of the answer stays above a new form. */
const ABOVE_FORM_PX = 72;

const ring =
  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40";
const linkClass = `rounded font-semibold underline decoration-synergy-light-blue decoration-2 underline-offset-2 hover:decoration-synergy-dark-grey ${ring}`;
const smallButton = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border-2 border-synergy-light-grey bg-white px-3 text-sm font-bold text-synergy-dark-grey hover:border-synergy-light-blue ${ring}`;

const LOOK: Partial<AssistantClasses> = {
  thread: "flex flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-4",
  question:
    "ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-synergy-light-blue/15 px-4 py-2 text-base",
  answer: "max-w-full text-base leading-relaxed",
  note: "text-sm text-synergy-dark-grey/75",
  failure:
    "space-y-3 rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm",
  suggestion: `min-h-[44px] rounded-2xl border-2 border-synergy-light-grey bg-white px-4 py-2 text-left text-sm font-semibold hover:border-synergy-light-blue ${ring}`,
  link: linkClass,
  field: clsx(inputClass, "!px-3 !py-2.5"),
  primary: `inline-flex h-12 w-12 items-center justify-center rounded-xl bg-synergy-dark-grey text-white hover:bg-black disabled:opacity-40 ${ring}`,
  secondary: smallButton,
};

/** Visitors need not know who pays for what. */
const forVisitors = (texts: AssistantTexts): AssistantTexts => ({
  ...texts,
  failures: { ...texts.failures, no_credit: texts.failures.not_available },
});
const TEXTS = { de: forVisitors(GERMAN), en: forVisitors(ENGLISH) };

/**
 * Cards come while Claude is still looking things up. They are shown below
 * the finished answer, and never move once somebody types in them.
 */
const withCardsLast = (
  messages: readonly AssistantMessage[],
  isRunning: boolean
): AssistantMessage[] =>
  messages.map((message, place) => {
    if (!message.parts.some(({ type }) => type === "card")) return message;
    const isWriting = isRunning && place === messages.length - 1;
    const rest = message.parts.filter(({ type }) => type !== "card");
    const cards = message.parts.filter(({ type }) => type === "card");
    return { ...message, parts: isWriting ? rest : [...rest, ...cards] };
  });

const isPhone = (): boolean => window.matchMedia("(max-width: 639px)").matches;

/**
 * On a phone the keyboard lies over the page instead of making it smaller.
 * Without this the field for the question, or the top of the chat, would be
 * out of sight while somebody types.
 */
function useVisibleHeight(
  panel: RefObject<HTMLElement>,
  isShown: boolean
): void {
  useEffect(() => {
    const visible = window.visualViewport;
    if (!isShown || !visible) return;
    const fit = () => {
      const { style } = panel.current ?? {};
      if (!style) return;
      // Whoever has zoomed in wants to see a part of it larger.
      const fits = isPhone() && visible.scale === 1;
      style.height = fits ? `${visible.height}px` : "";
      style.top = fits ? `${visible.offsetTop}px` : "";
    };
    fit();
    visible.addEventListener("resize", fit);
    visible.addEventListener("scroll", fit);
    return () => {
      visible.removeEventListener("resize", fit);
      visible.removeEventListener("scroll", fit);
    };
  }, [panel, isShown]);
}

/** The chat with the digital assistant; on a phone it fills the screen. */
export const AssistantPanel = ({ isShown, onClose }: AssistantPanelProps) => {
  const t = useTranslations("LandingPage.Assistant");
  const locale = useLocale();
  const isEnglish = locale.startsWith("en");
  const texts = isEnglish ? TEXTS.en : TEXTS.de;

  const transport = useMemo(
    () =>
      visitorTransport({
        url: `/${locale}/api/website-assistent`,
        data: () => ({ locale, page: window.location.pathname }),
      }),
    [locale]
  );
  const assistant = useAssistant({ transport });
  const { messages, phase } = assistant;
  const isRunning = phase === "running";
  const shown = useMemo(
    () => withCardsLast(messages, isRunning),
    [messages, isRunning]
  );

  const panel = useRef<HTMLElement>(null);
  // With a keyboard on the screen the notice would be out of sight.
  const [startsInField] = useState(
    () => window.matchMedia("(pointer: fine)").matches
  );
  useEffect(() => {
    if (!isShown) return;
    const field = startsInField
      ? panel.current?.querySelector<HTMLElement>("form textarea")
      : null;
    (field ?? panel.current)?.focus({ preventScroll: true });
  }, [isShown, startsInField]);

  useVisibleHeight(panel, isShown);

  // The thread scrolls to its end; a new form should be seen from its start.
  const forms = shown.reduce(
    (sum, { parts }) =>
      sum +
      parts.filter((part) => part.type === "card" && part.card.kind === FORM)
        .length,
    0
  );
  useEffect(() => {
    const all = panel.current?.querySelectorAll<HTMLElement>("[data-form]");
    const form = all?.[all.length - 1];
    const thread = form?.closest<HTMLElement>('[role="log"]');
    if (!forms || !form || !thread) return;
    thread.scrollTop +=
      form.getBoundingClientRect().top -
      thread.getBoundingClientRect().top -
      ABOVE_FORM_PX;
  }, [forms]);

  /** Behind a full screen nobody sees the page a link leads to. */
  const onLink = ({ target }: MouseEvent) => {
    const link = (target as Element).closest?.("a");
    if (link?.getAttribute("href")?.startsWith("/") && !link.target) {
      if (isPhone()) onClose();
    }
  };

  const privacyLink = (chunks: ReactNode) => (
    <Link href="/datenschutz" target="_blank" className={linkClass}>
      {chunks}
    </Link>
  );
  const whatsapp = (
    <a
      href={WHATSAPP_LINK}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("whatsappLabel")}
      className={smallButton}
    >
      <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-[#25d366]" />
      {t("whatsapp")}
    </a>
  );
  /** Below the input there is no room for the words next to WhatsApp. */
  const restart = (isShort = false) => (
    <button
      type="button"
      onClick={() => void assistant.reset()}
      className={smallButton}
      {...(isShort && { "aria-label": t("restart"), title: t("restart") })}
    >
      <RotateCcw aria-hidden className="h-4 w-4 shrink-0" />
      {!isShort && t("restart")}
    </button>
  );

  return (
    <section
      ref={panel}
      role="dialog"
      aria-label={t("title")}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className={clsx(
        "fixed inset-x-0 top-0 z-[60] h-[100dvh] flex-col bg-white text-synergy-dark-grey focus:outline-none sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(42rem,calc(100dvh-2rem))] sm:w-[26rem] sm:overflow-hidden sm:rounded-2xl sm:shadow-2xl sm:shadow-black/25 sm:ring-1 sm:ring-black/10",
        isShown ? "flex" : "hidden"
      )}
    >
      <header className="flex items-center gap-2 bg-synergy-dark-grey py-2 pl-4 pr-2 text-white">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold leading-tight">{t("title")}</h2>
          <p className="text-sm leading-tight text-white/85">{t("subtitle")}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          title={t("close")}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue"
        >
          <X aria-hidden className="h-6 w-6" />
        </button>
      </header>

      <div onClick={onLink} className="flex min-h-0 flex-1 flex-col">
        <AssistantMessages
          assistant={{
            ...assistant,
            messages: shown,
            // The server names in German what it is doing.
            status:
              isEnglish && assistant.status ? t("working") : assistant.status,
          }}
          texts={texts}
          classes={LOOK}
          className="min-h-0 flex-1"
          renderCard={(card) => <WebsiteCardView card={card} />}
          welcome={
            <div className="space-y-3">
              <p className="rounded-2xl rounded-bl-md bg-gray-100 px-4 py-3">
                {t("welcome")}
              </p>
              <p className="text-sm leading-snug text-synergy-dark-grey/90">
                {t.rich("notice", { link: privacyLink })}
              </p>
            </div>
          }
          startQuestions={["services", "costs", "companies"].map((key) =>
            t(`startQuestions.${key}`)
          )}
          failureAction={
            <>
              {["chat_full", "refused", "too_long"].includes(
                assistant.failure?.code ?? ""
              ) && restart()}
              {whatsapp}
            </>
          }
        />
      </div>

      <div className="space-y-2 border-t border-synergy-light-grey px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <AssistantInput
          texts={texts}
          classes={LOOK}
          isRunning={isRunning}
          maxLength={MAX_QUESTION}
          onAsk={(text) => assistant.ask({ text })}
          onStop={assistant.stop}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs leading-snug text-synergy-dark-grey/80">
            {t.rich("footer", { link: privacyLink })}
          </p>
          {messages.length > 0 && !isRunning && restart(true)}
          {whatsapp}
        </div>
      </div>
    </section>
  );
};

export default AssistantPanel;
