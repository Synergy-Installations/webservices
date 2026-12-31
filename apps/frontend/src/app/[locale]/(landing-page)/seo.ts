import type { Metadata } from "next";

/**
 * Titel und Beschreibungen für Google, KI-Suchen und Link-Vorschauen
 * (LinkedIn, WhatsApp …). Hier zentral gepflegt, je Sprache.
 */
type Lang = "de" | "en";
type PageKey =
  | "home"
  | "leistungen"
  | "referenzen"
  | "afrika"
  | "ueberUns"
  | "kontakt"
  | "montageBuchen"
  | "pvKonfigurator"
  | "energieberater"
  | "preise"
  | "impressum"
  | "datenschutz"
  | "nutzungsbedingungen";

const SITE = {
  de: {
    title:
      "Photovoltaik Projektumsetzung & PV-Montage für Fachbetriebe | SYNERGIE",
    description:
      "Ihr Montagepartner für Photovoltaik und Stromspeicher aller Größen: Materialbeschaffung, Montage und Demontage, Wartung & Service und Projektmanagement für EPC, Elektro- und Haustechnikbetriebe – in ganz Österreich, Deutschland, Europa und Sambia.",
    keywords: [
      "Photovoltaik Montage",
      "PV-Montage",
      "PV Montagepartner",
      "PV Montagefirma",
      "PV Subunternehmer",
      "Photovoltaik Subunternehmer",
      "Photovoltaik Projektumsetzung",
      "Photovoltaik Projektmanagement",
      "PV Materialbeschaffung",
      "PV Großhandel Montage",
      "PV Demontage",
      "PV Demontage und Wiedermontage Dachsanierung",
      "Photovoltaik Wartung",
      "PV Service und Wartung",
      "Stromspeicher Montage",
      "Batteriespeicher Installation",
      "Speicher nachrüsten",
      "Gewerbespeicher Montage",
      "Großspeicher Montage",
      "EPC Photovoltaik",
      "PV Generalunternehmer",
      "Freiflächenanlage Montage",
      "PV Freifläche nachgeführt",
      "PV Großanlage Montage",
      "PV Gewerbedach Montage",
      "PV Industriedach",
      "PV Flachdach Montage",
      "PV Ziegeldach Montage",
      "PV Prefa Dach Montage",
      "PV Eternit Dach Montage",
      "PV Blechdach Montage",
      "PV Fassade Montage",
      "PV Carport Montage",
      "PV Engineering",
      "Anlagenservice Photovoltaik",
      "PV Montage für Elektriker",
      "PV Montage für Installateure",
      "Montagekapazität Photovoltaik",
      "Photovoltaik Österreich",
      "PV Montage Wien",
      "PV Montage Niederösterreich",
      "PV Montage Burgenland",
      "PV Montage Steiermark",
      "PV Montage Oberösterreich",
      "PV Montage Salzburg",
      "PV Montage Kärnten",
      "PV Montage Tirol",
      "PV Montage Vorarlberg",
      "PV Montage Innsbruck",
      "PV Montage Graz",
      "PV Montage Linz",
      "PV Montage Deutschland",
      "PV Montage Bayern",
      "Photovoltaik Montage Europa",
      "Photovoltaik Sambia",
      "Solar Zambia",
      "SYNERGIE Montagen Riegler",
    ],
    ogLocale: "de_AT",
  },
  en: {
    title:
      "Photovoltaic Project Delivery & PV Installation for Contractors | SYNERGIE",
    description:
      "Your installation partner for PV and battery storage of all sizes: material procurement, installation and dismantling, maintenance & service and project management for EPCs and electrical contractors – throughout Austria, Germany, Europe and Zambia.",
    keywords: [
      "PV installation",
      "photovoltaic installation partner",
      "solar installation subcontractor",
      "solar EPC subcontractor",
      "PV project management",
      "PV material procurement",
      "PV dismantling and reinstallation",
      "PV operation and maintenance",
      "solar maintenance and service",
      "battery storage installation",
      "commercial battery storage installation",
      "ground-mounted PV installation",
      "single-axis tracker installation",
      "commercial rooftop PV installation",
      "PV engineering",
      "PV installation Austria",
      "PV installation Vienna",
      "PV installation Tyrol",
      "PV installation Salzburg",
      "PV installation Germany",
      "solar installation Europe",
      "solar installation Zambia",
      "solar EPC Zambia",
      "photovoltaics Africa",
      "SYNERGIE Montagen Riegler",
    ],
    ogLocale: "en_GB",
  },
} as const;

const PAGES: Record<
  PageKey,
  Record<Lang, { title: string; description: string }>
> = {
  home: {
    de: { title: SITE.de.title, description: SITE.de.description },
    en: { title: SITE.en.title, description: SITE.en.description },
  },
  leistungen: {
    de: {
      title: "Leistungen: PV-Engineering, Montage & Anlagenservice",
      description:
        "Photovoltaik und Stromspeicher aller Größen auf jedem Untergrund: Materialbeschaffung, Planung, Montage und Demontage, Projektmanagement, Wartung & Service – in allen Bundesländern, Deutschland, Europa und Sambia.",
    },
    en: {
      title: "Services: PV Engineering, Installation & System Service",
      description:
        "PV and battery storage of all sizes on any surface: material procurement, planning, installation and dismantling, project management, maintenance & service – throughout Austria, Germany, Europe and Zambia.",
    },
  },
  referenzen: {
    de: {
      title: "Referenzen: PV-Projekte, Partner & Bewertungen",
      description:
        "Photovoltaik-Projekte von SYNERGIE: Dachanlagen, PV-Fassaden, Carports und Freiflächenanlagen in Wien, Niederösterreich, Burgenland und darüber hinaus – mit Partnerbetrieben und Kundenstimmen. Wir montieren Module, Wechselrichter, Speicher und Unterkonstruktionen von Huawei, Fronius, SMA, Sungrow, SolarEdge, LONGi, Trina, JA Solar, Jinko, Schletter, K2 und vielen mehr.",
    },
    en: {
      title: "References: PV projects, partners & reviews",
      description:
        "Photovoltaic projects by SYNERGIE: rooftop systems, PV façades, carports and ground-mounted systems in Vienna, Lower Austria, Burgenland and beyond – with partner companies and customer reviews. We install modules, inverters, storage and mounting systems from Huawei, Fronius, SMA, Sungrow, SolarEdge, LONGi, Trina, JA Solar, Jinko, Schletter, K2 and many more.",
    },
  },
  afrika: {
    de: {
      title: "Afrika: Verein Synergie Entwicklungs Arbeit & MaMwaRi",
      description:
        "Unser Engagement in Sambia: der gemeinnützige Verein Synergie Entwicklungs Arbeit (Strom für Bildung, Spendenkonto) und – getrennt davon – MaMwaRi Circular Farming Limited. Photovoltaik und Speicher in Sambia.",
    },
    en: {
      title: "Africa: Synergie Entwicklungs Arbeit & MaMwaRi",
      description:
        "Our commitment in Zambia: the non-profit association Synergie Entwicklungs Arbeit (power for education, donation account) and – separately – MaMwaRi Circular Farming Limited. Photovoltaics and storage in Zambia.",
    },
  },
  ueberUns: {
    de: {
      title: "Über uns – Ihr Montagepartner für Photovoltaik",
      description:
        "SYNERGIE Montagen Riegler GmbH aus Großau: ein fixer Ansprechpartner mit Handschlagqualität für Photovoltaik-Projekte in Europa und Afrika.",
    },
    en: {
      title: "About us – Your installation partner for photovoltaics",
      description:
        "SYNERGIE Montagen Riegler GmbH from Großau, Austria: one fixed contact person you can rely on for photovoltaic projects in Europe and Africa.",
    },
  },
  kontakt: {
    de: {
      title: "Kontakt – Ihr PV-Projekt anfragen",
      description:
        "Jetzt Photovoltaik-Projekt anfragen – wir melden uns innerhalb von 24 Stunden. SYNERGIE Montagen Riegler GmbH, Großau, Telefon +43 664 244 87 42, office@synergie.cc.",
    },
    en: {
      title: "Contact – Request your PV project",
      description:
        "Request your photovoltaic project now – we will get back to you within 24 hours. SYNERGIE Montagen Riegler GmbH, Großau, phone +43 664 244 87 42, office@synergie.cc.",
    },
  },
  montageBuchen: {
    de: {
      title: "PV Montage buchen",
      description:
        "PV-Montage online buchen: Projektunterlagen hochladen, Angaben prüfen, absenden – Rückmeldung innerhalb von 24 Stunden. Material, Planung, Montage und Projektmanagement aus einer Hand.",
    },
    en: {
      title: "Book PV installation",
      description:
        "Book your PV installation online: upload project documents, check the details, send – reply within 24 hours. Material, planning, installation and project management from a single source.",
    },
  },
  pvKonfigurator: {
    de: {
      title: "PV-Konfigurator: Photovoltaikanlage planen",
      description:
        "Photovoltaikanlage online planen: Strombedarf angeben, Dach auf dem Luftbild einzeichnen, Ertrag, Ersparnis und Richtwert für den Preis ansehen. Für Haus, Betrieb und Landwirtschaft in ganz Österreich.",
    },
    en: {
      title: "PV configurator: plan your photovoltaic system",
      description:
        "Plan your photovoltaic system online: enter your power use, draw your roof on the aerial photo, see yield, savings and a guide price. For homes, businesses and farms throughout Austria.",
    },
  },
  energieberater: {
    de: {
      title: "Energieberater: Was passt zu Ihrem Haus?",
      description:
        "Wärmepumpe, Stromspeicher, Sanierung oder dynamischer Stromtarif: ein paar Fragen beantworten und eine erste ehrliche Einschätzung mit Quellen ansehen. Ohne Anmeldung, für Häuser in ganz Österreich.",
    },
    en: {
      title: "Energy adviser: what suits your home?",
      description:
        "Heat pump, battery storage, renovation or dynamic electricity tariff: answer a few questions and see a first honest estimate with its sources. No account needed, for homes throughout Austria.",
    },
  },
  preise: {
    de: {
      title: "Preise für das Dashboard",
      description:
        "Pakete und Preise für Montagefirmen und ihre Kunden: Anfragen, Termine, Angebote und Baustellen an einem Ort. Monatlich oder jährlich, mit Vergleich.",
    },
    en: {
      title: "Prices of the dashboard",
      description:
        "Plans and prices for installation companies and their customers: requests, appointments, offers and sites in one place. Monthly or yearly, with a comparison.",
    },
  },
  impressum: {
    de: {
      title: "Impressum",
      description: "Impressum der SYNERGIE Montagen Riegler GmbH, Großau.",
    },
    en: {
      title: "Imprint",
      description:
        "Imprint of SYNERGIE Montagen Riegler GmbH, Großau, Austria.",
    },
  },
  datenschutz: {
    de: {
      title: "Datenschutz",
      description: "Datenschutzerklärung der SYNERGIE Montagen Riegler GmbH.",
    },
    en: {
      title: "Privacy policy",
      description: "Privacy policy of SYNERGIE Montagen Riegler GmbH.",
    },
  },
  nutzungsbedingungen: {
    de: {
      title: "Nutzungsbedingungen",
      description: "Nutzungsbedingungen der Website synergie.cc.",
    },
    en: {
      title: "Terms of use",
      description: "Terms of use of the synergie.cc website.",
    },
  },
};

const langOf = (locale?: string): Lang => (locale === "en" ? "en" : "de");

/** Grund-Einstellungen für alle Seiten (Layout). */
export const siteMetadata = (locale?: string): Metadata => {
  const l = langOf(locale);
  const s = SITE[l];
  return {
    metadataBase: new URL("https://synergie.cc"),
    title: { default: s.title, template: "%s | SYNERGIE" },
    description: s.description,
    keywords: [...s.keywords],
    openGraph: {
      title: s.title,
      description: s.description,
      url: "https://synergie.cc",
      siteName: "SYNERGIE",
      images: [
        {
          url: "https://synergie.cc/brand/og-synergie.jpg",
          width: 1200,
          height: 630,
          alt:
            l === "en"
              ? "SYNERGIE – Photovoltaic project delivery"
              : "SYNERGIE – Photovoltaik Projektumsetzung",
        },
      ],
      locale: s.ogLocale,
      type: "website",
    },
  };
};

/** Titel + Beschreibung für eine einzelne Seite. */
export const pageMetadata = (
  key: PageKey,
  locale: string | undefined,
  canonical: string
): Metadata => {
  const p = PAGES[key][langOf(locale)];
  // Echte Adresse mit Sprachkürzel (ohne Umleitung) + Verknüpfung DE/EN,
  // damit Google weiß, dass beide Sprachfassungen zusammengehören.
  const path = new URL(canonical).pathname.replace(/\/$/, "");
  const url = (l: string) => `https://synergie.cc/${l}${path}`;
  return {
    // Startseite: vollständiger Titel ohne Zusatz
    title: key === "home" ? { absolute: p.title } : p.title,
    description: p.description,
    alternates: {
      canonical: url(langOf(locale) === "en" ? "en" : "at-AT"),
      languages: {
        "de-AT": url("at-AT"),
        en: url("en"),
        "x-default": url("at-AT"),
      },
    },
    openGraph: {
      ...siteMetadata(locale).openGraph,
      url: url(langOf(locale) === "en" ? "en" : "at-AT"),
      title: key === "home" ? p.title : `${p.title} | SYNERGIE`,
      description: p.description,
    },
  };
};

/** Einsatzgebiet für Strukturdaten: alle Bundesländer, DACH, Europa, Sambia. */
export const areaServed = (en: boolean) => [
  ...(en
    ? [
        "Vienna",
        "Lower Austria",
        "Burgenland",
        "Styria",
        "Upper Austria",
        "Salzburg",
        "Carinthia",
        "Tyrol",
        "Vorarlberg",
      ]
    : [
        "Wien",
        "Niederösterreich",
        "Burgenland",
        "Steiermark",
        "Oberösterreich",
        "Salzburg",
        "Kärnten",
        "Tirol",
        "Vorarlberg",
      ]
  ).map((name) => ({ "@type": "State", name })),
  { "@type": "Country", name: en ? "Austria" : "Österreich" },
  { "@type": "Country", name: en ? "Germany" : "Deutschland" },
  { "@type": "Place", name: en ? "Europe" : "Europa" },
  { "@type": "Country", name: en ? "Zambia" : "Sambia" },
  { "@type": "Place", name: en ? "Africa" : "Afrika" },
];

/**
 * Strukturdaten für die Leistungs-Seite: sagt Google und KI-Suchen klar,
 * welche Leistungen SYNERGIE anbietet, für wen und wo.
 */
export const servicesJsonLd = (locale?: string) => {
  const en = langOf(locale) === "en";
  const groups: [string, string[]][] = en
    ? [
        [
          "Consulting & Engineering",
          [
            "Feasibility studies",
            "Technical support",
            "Concept design",
            "Permit procedures",
            "Planning",
          ],
        ],
        [
          "Implementation",
          [
            "Project management",
            "Site supervision",
            "Construction and installation",
            "Material procurement",
            "General contractor",
            "PV installation of all sizes",
            "Battery storage installation",
            "Dismantling and reinstallation",
          ],
        ],
        [
          "System service",
          ["Maintenance", "Troubleshooting", "Cleaning", "Storage retrofit"],
        ],
      ]
    : [
        [
          "Beratung & Engineering",
          [
            "Machbarkeitsstudien",
            "Technische Unterstützung",
            "Konzeptdesign",
            "Behördenverfahren",
            "Planung",
          ],
        ],
        [
          "Umsetzung",
          [
            "Projektmanagement",
            "Örtliche Bauaufsicht",
            "Bauausführung",
            "Materialbeschaffung",
            "Generalunternehmer",
            "PV-Montage aller Größen",
            "Stromspeicher-Montage",
            "Demontage und Wiedermontage",
          ],
        ],
        [
          "Anlagenservice",
          ["Wartung", "Fehlerbehebung", "Reinigung", "Speicher nachrüsten"],
        ],
      ];
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    serviceType: en
      ? "Photovoltaic project delivery and PV installation"
      : "Photovoltaik Projektumsetzung und PV-Montage",
    name: en
      ? "PV engineering, installation & system service"
      : "PV-Engineering, Montage & Anlagenservice",
    url: `https://synergie.cc/${en ? "en" : "at-AT"}/leistungen`,
    provider: { "@id": "https://synergie.cc/#organization" },
    areaServed: areaServed(en),
    audience: {
      "@type": "BusinessAudience",
      audienceType: en
        ? "EPC companies, electrical and building services contractors, plant operators, planners, property managers, real estate developers, architects"
        : "EPC-Unternehmen, Elektro- und Haustechnikbetriebe, Anlagenbetreiber, Planungsbüros, Hausverwaltungen, Immobilienentwickler, Architekten",
    },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: en ? "Services" : "Leistungen",
      itemListElement: groups.map(([name, items]) => ({
        "@type": "OfferCatalog",
        name,
        itemListElement: items.map((n) => ({
          "@type": "Offer",
          itemOffered: { "@type": "Service", name: n },
        })),
      })),
    },
  };
};
