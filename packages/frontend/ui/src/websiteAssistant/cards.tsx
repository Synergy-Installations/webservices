"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ArrowRight,
  Check,
  ExternalLink,
  House,
  type LucideIcon,
  Mail,
  MessageCircle,
  Phone,
  Sun,
  Wrench,
} from "lucide-react";
import { useLocale, useMessages, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { AssistantCard } from "@com.synergy/frontend-backend-dashboard/assistant/events";
import {
  type FundingSource,
  PHONE_LINK,
  readCard,
  type Way,
  WAY_PATHS,
  WHATSAPP_LINK,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/cards";
import {
  type ContactFormValue,
  ContactStep,
  EMPTY_CONTACT,
} from "../pvConfigurator/ContactStep";

const ICONS: Record<Way, LucideIcon> = {
  "pv-konfigurator": Sun,
  energieberater: House,
  kontaktformular: Mail,
  "montage-buchen": Wrench,
  telefon: Phone,
  whatsapp: MessageCircle,
};

/** One way to go on, the whole card is the link. */
const WayCard = ({ way }: { way: Way }) => {
  const t = useTranslations("LandingPage.Assistant");
  const Icon = ICONS[way];
  const path = WAY_PATHS[way];
  const look =
    "flex min-h-[56px] items-center gap-3 rounded-2xl border-2 border-synergy-light-blue/50 bg-white px-4 py-3 hover:border-synergy-light-blue hover:bg-synergy-light-blue/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40";
  const content = (
    <>
      <Icon aria-hidden className="h-6 w-6 shrink-0 text-synergy-light-blue" />
      <span className="min-w-0 flex-1">
        <span className="block font-bold leading-tight">
          {t(`ways.${way}.title`)}
        </span>
        <span className="block text-sm leading-snug text-synergy-dark-grey/80">
          {t(`ways.${way}.text`)}
        </span>
      </span>
      <ArrowRight aria-hidden className="h-5 w-5 shrink-0" />
    </>
  );
  if (path) {
    return (
      <Link href={path} className={look}>
        {content}
      </Link>
    );
  }
  return way === "telefon" ? (
    <a href={PHONE_LINK} className={look}>
      {content}
    </a>
  ) : (
    <a
      href={WHATSAPP_LINK}
      target="_blank"
      rel="noopener noreferrer"
      className={look}
    >
      {content}
      <span className="sr-only">({t("newTab")})</span>
    </a>
  );
};

/** A day as 2026-12-01, the way people write it in this language. */
const dayText = (day: string, locale: string): string => {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? day
    : new Intl.DateTimeFormat(locale.startsWith("en") ? "en-GB" : "de-AT", {
        dateStyle: "long",
        timeZone: "UTC",
      }).format(date);
};

/** Where the released funding is described, so that nobody has to believe us. */
const FundingCard = ({ sources }: { sources: FundingSource[] }) => {
  const t = useTranslations("LandingPage.Assistant");
  const locale = useLocale();
  return (
    <div className="rounded-2xl border-2 border-synergy-light-grey bg-white px-4 py-3">
      <p className="text-sm font-bold">{t("funding.title")}</p>
      <ul className="mt-2 space-y-2">
        {sources.map(({ measure, agency, link, asOf }) => (
          <li key={`${measure}-${link}`} className="text-sm leading-snug">
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-start gap-1.5 rounded font-semibold underline decoration-synergy-light-blue decoration-2 underline-offset-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40"
            >
              {agency}: {measure}
              <ExternalLink aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="sr-only">({t("newTab")})</span>
            </a>
            <span className="block text-synergy-dark-grey/75">
              {t("funding.asOf", { day: dayText(asOf, locale) })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * The short form for an Anfrage. The assistant has filled in the concern; the
 * visitor checks it, adds how to reach them and sends it. What is typed here
 * does not go to Claude.
 */
const RequestCard = ({
  concern,
  place,
}: {
  concern: string;
  place: string;
}) => {
  const t = useTranslations("LandingPage.Assistant");
  const locale = useLocale();
  const messages = useMessages() as Record<string, any>;
  const [contact, setContact] = useState<ContactFormValue>(() => ({
    ...EMPTY_CONTACT,
    message: concern,
    address: place,
  }));
  const [isSent, setIsSent] = useState(false);

  const send = async ({
    consent,
    extraNote,
    ...sender
  }: ContactFormValue): Promise<void> => {
    // The questionnaire is large and only needed now.
    const { forgetRemembered, questionnaireWith } =
      await import("../pvConfigurator/questionnaire");
    const response = await fetch(`/${locale}/api/website-assistent/anfrage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contact: sender,
        consent,
        extraNote,
        locale,
        data: forgetRemembered(
          questionnaireWith(
            messages.LandingPage.ContactUs.Funnel.questions,
            null,
            sender
          )
        ),
      }),
    });
    if (!response.ok) throw new Error(String(response.status));
    setIsSent(true);
  };

  return (
    <div
      data-form
      className="rounded-2xl border-2 border-synergy-light-blue bg-white p-4"
    >
      {isSent ? (
        <div role="status" className="flex items-start gap-3">
          <Check
            aria-hidden
            className="mt-0.5 h-6 w-6 shrink-0 text-green-700"
          />
          <div>
            <p className="font-bold">{t("contact.sentTitle")}</p>
            <p className="mt-1 text-sm">{t("contact.sentText")}</p>
          </div>
        </div>
      ) : (
        <>
          <p className="font-bold">{t("contact.title")}</p>
          <p className="mb-4 mt-1 text-sm leading-snug">{t("contact.intro")}</p>
          <ContactStep
            isCompact
            texts="LandingPage.Assistant"
            value={contact}
            onChange={setContact}
            onSend={send}
          />
        </>
      )}
    </div>
  );
};

/** The component behind a card of the assistant; nothing if unknown. */
export const WebsiteCardView = ({ card }: { card: AssistantCard }) => {
  const known = useMemo(() => readCard(card), [card]);
  switch (known?.kind) {
    case "way":
      return <WayCard way={known.way} />;
    case "funding":
      return <FundingCard sources={known.sources} />;
    case "request":
      return <RequestCard concern={known.concern} place={known.place} />;
    default:
      return null;
  }
};
