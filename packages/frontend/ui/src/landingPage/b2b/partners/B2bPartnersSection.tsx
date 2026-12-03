"use client";

import { useMessages, useTranslations } from "next-intl";
import { Marquee } from "../../../shared/marquee/Marquee";
import { isTrueSet } from "../../../shared/utils/math/Boolean";

/* eslint-disable-next-line */
export interface B2bPartnersSectionProps {}

type Logo = { name: string; src: string };

const CDN = "https://synergy-webservices-assets.b-cdn.net";

/** Alte Einträge (nur Pfad) und neue Einträge ({ name, src }) erlauben. */
const toLogos = (list: unknown): Logo[] =>
  Array.isArray(list)
    ? list.map((l) => (typeof l === "string" ? { name: "", src: l } : l))
    : [];

/** Logos unter /frontend/ liegen am Bild-Server, /brand/ liegt lokal. */
const logoUrl = (src: string) =>
  src.startsWith("/frontend/") ? `${CDN}${src}?w=320&q=75` : src;

const LogoRow = ({
  logos,
  alt,
  reverse,
}: {
  logos: Logo[];
  alt: string;
  reverse?: boolean;
}) => (
  <div className="container mx-auto px-6 lg:px-0">
    <ul
      className="flex items-center justify-center space-x-6 overflow-x-auto [mask-image:_linear-gradient(to_right,transparent_0,_black_10%,_black_90%,transparent_100%)]"
      data-aos={reverse ? "fade-right" : "fade-left"}
    >
      <Marquee
        pauseOnHoverProp={isTrueSet("true")}
        reverse={reverse}
        // 2 Kopien reichen für eine lückenlose Schleife (weniger Bilder laden)
        repeat={2}
        // Tempo: ca. 4 Sekunden pro Logo, damit es bei vielen Logos nicht zu schnell wird
        style={
          {
            "--duration": `${Math.max(logos.length, 8) * 4}s`,
          } as React.CSSProperties
        }
      >
        {logos.map((logo) => (
          <li
            key={logo.src}
            title={logo.name || undefined}
            className="snap-center flex-shrink-0 w-40 h-24 flex items-center justify-center bg-gray-100 rounded-lg p-4"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoUrl(logo.src)}
              alt={logo.name ? `${logo.name} ${alt}` : alt}
              width={160}
              height={80}
              loading="lazy"
              className="max-h-full max-w-full object-contain"
            />
          </li>
        ))}
      </Marquee>
    </ul>
  </div>
);

/** Unsichtbarer Text für Google und KI-Suchen: alle Namen als Liste. */
const SeoNames = ({
  intro,
  logos,
  more = [],
}: {
  intro: string;
  logos: Logo[];
  more?: string[];
}) => {
  const names = [...logos.map((l) => l.name), ...more].filter(Boolean);
  if (names.length === 0) return null;
  return (
    <div className="sr-only">
      <p>{intro}</p>
      <ul>
        {names.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
};

export const B2bPartnersSection = (props: B2bPartnersSectionProps) => {
  const t = useTranslations("LandingPage.B2B.Partners");
  const tc = useTranslations("LandingPage.B2B.Clients");
  const messages = useMessages() as any;
  const partnerLogos = toLogos(messages?.LandingPage?.B2B?.Partners?.logos);
  // Firmenkunden-Logos (lokal unter /brand/kunden/), laufen gegenläufig
  const clientLogos = toLogos(messages?.LandingPage?.B2B?.Clients?.logos);

  return (
    <section className="bg-white py-12 md:py-16 w-full">
      <div
        className="container mx-auto px-6 lg:px-0 text-center mb-8"
        data-aos="fade-up"
      >
        <h2 className="text-3xl md:text-4xl font-bold">{t("title")}</h2>
      </div>
      <LogoRow logos={partnerLogos} alt={t("logoAlt")} reverse />
      <SeoNames
        intro={t("seoText")}
        logos={partnerLogos}
        more={messages?.LandingPage?.B2B?.Partners?.moreNames}
      />
      {clientLogos.length > 0 ? (
        <>
          <div
            className="container mx-auto px-6 lg:px-0 text-center mt-16 mb-8"
            data-aos="fade-up"
          >
            <h2 className="text-3xl md:text-4xl font-bold">{tc("title")}</h2>
          </div>
          <LogoRow logos={clientLogos} alt={tc("logoAlt")} />
          <SeoNames intro={tc("seoText")} logos={clientLogos} />
        </>
      ) : null}
    </section>
  );
};

export default B2bPartnersSection;
