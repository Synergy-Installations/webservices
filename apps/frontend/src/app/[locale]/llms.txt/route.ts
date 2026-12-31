import { withoutCompany } from "../../../lib/company";

/**
 * llms.txt – kurze Firmenbeschreibung für KI-Suchen (ChatGPT, Claude,
 * Perplexity …). Erreichbar unter https://synergie.cc/llms.txt
 * (wird automatisch auf /at-AT/llms.txt weitergeleitet).
 */
const TEXT = `# SYNERGIE Montagen Riegler GmbH

> Montagepartner für Photovoltaik und Stromspeicher aller Größen mit Sitz in Großau (Niederösterreich, Österreich). SYNERGIE übernimmt Materialbeschaffung, Planung, Montage und Demontage, Projektmanagement sowie Wartung & Service – auf jedem Untergrund, vom Einfamilienhaus bis zur Freiflächenanlage. Für Elektro- und Haustechnikbetriebe, EPC-Unternehmen und Projektentwickler in allen österreichischen Bundesländern, in Deutschland, Europa und Afrika (Schwerpunkt Sambia). Gegründet 2022. Ein fixer Ansprechpartner mit Handschlagqualität.

## Leistungen

- Beratung & Engineering: Machbarkeitsstudien, technische Unterstützung, Konzeptdesign, Behördenverfahren, Planung
- Umsetzung: Projektmanagement, örtliche Bauaufsicht, Bauausführung (Montage von Dachanlagen, PV-Fassaden, PV-Überdachungen und Freiflächenanlagen), Materialbeschaffung, Generalunternehmer
- Anlagenservice: Wartung, Fehlerbehebung, Reinigung, Speicher nachrüsten
- Stromspeicher: Montage von Batteriespeichern aller Größen (Heim-, Gewerbe- und Großspeicher)
- Demontage und Wiedermontage: z. B. bei Dachsanierung, Umbau oder Repowering
- Kapazität: bis zu 9 Monteure in 2 bis 3 Wochen einsatzbereit, Netzwerk aus bis zu 30 Händlern und Dienstleistern; 1 MW in rund 26 Werktagen
- Qualität: Vorarbeiter mit über 6 Jahren Praxis, ISO 9001, IPMA-Projektmanagement, Vier-Augen-Prinzip, Bautagebuch, Abschlussmappe (Fotodokumentation, technischer Projektbericht, E-Befund, Datenblätter)
- Partnerprogramm: quartalsweise Umsatzbeteiligung und Rabatte ab einer vereinbarten Zahl an Anlagen

## Anlagen und Untergründe

Photovoltaik und Speicher aller Größen: Einfamilienhaus, Gewerbe- und Industriedach, Freifläche (fix oder nachgeführt), Fassade, Carport, Überdachung. Untergründe: Ziegel, Prefa und Blech, Eternit und Welleternit, Flachdach und Gründach, Freifläche; Sonderlösungen für Denkmalschutz, Hanglage und Hochwassergebiet.

## Marken, die wir montieren

Wechselrichter und Speicher: Huawei, Fronius, SMA, Sungrow, SolarEdge, Enphase, Kostal, Hoymiles, Tigo, Deye, FoxESS, ZCS Azzurro, Growatt, SolaX Power, Sigenergy, BYD.
PV-Module: LONGi, Trina Solar, JA Solar, Jinko Solar, Canadian Solar, Aiko, Astronergy, DAH Solar, Tongwei, Jolywood, Sunpro Power, SoliTek, Solar Fabrik, Sonnenkraft.
Unterkonstruktionen: Schletter, SL Rack, K2 Systems, S:FLEX, Profiness, Varista, Aerocompact, Altamira.
Großhandel und Partner: Memodo, Tepto, Solarvie, Energy3000 solar, Sonepar, Würth, SHT, E&B Kantteile.

## Für wen

Haustechniker, Elektriker und Installateure; EPC-Unternehmen; Anlagenbetreiber; beratende und planende Betriebe; Hausverwaltungen, Immobilienentwickler und Architekten.

## Einsatzgebiet

Ganz Österreich – alle neun Bundesländer: Wien, Niederösterreich, Burgenland, Steiermark, Oberösterreich, Salzburg, Kärnten, Tirol und Vorarlberg. Außerdem Deutschland und weitere europäische Länder sowie Afrika mit Schwerpunkt Sambia.

## Zusammenarbeit

SYNERGIE arbeitet als Montage- und Projektpartner für Fachbetriebe: Ihr Kunde bleibt Ihr Kunde.

## Kontakt

- Firma: SYNERGIE Montagen Riegler GmbH, Anton Krenn Straße 23/2, 2540 Großau, Österreich
- Geschäftsführer: Michael Riegler
- Telefon: +43 664 244 87 42
- E-Mail: office@synergie.cc
- Rückmeldung auf Anfragen innerhalb von 24 Stunden
- Mitglied bei PV Austria, OVE und WKO

## Seiten

- [Startseite](https://synergie.cc/at-AT): Überblick, Ablauf in drei Schritten, Vorteile, häufige Fragen
- [Leistungen](https://synergie.cc/at-AT/leistungen): alle Leistungen im Detail, Projektfotos, Partner
- [Referenzen](https://synergie.cc/at-AT/referenzen): Projektfotos, Partner und Kundenstimmen
- [PV Montage buchen](https://synergie.cc/at-AT/contact-us-funnel): Projektunterlagen hochladen und Angebot anfragen
- [PV-Konfigurator](https://synergie.cc/at-AT/pv-konfigurator): Photovoltaikanlage selbst planen, mit Ertrag, Ersparnis und unverbindlichem Richtwert für den Preis
- [Über uns](https://synergie.cc/at-AT/about-us): Firma und Geschäftsführer
- [Afrika](https://synergie.cc/at-AT/afrika): gemeinnütziger Verein Synergie Entwicklungs Arbeit (Projekte und Spendenkonto in Sambia) und – getrennt davon – das Unternehmen MaMwaRi Circular Farming Limited
- [Kontakt](https://synergie.cc/at-AT/kontakt)
- [English version](https://synergie.cc/en): Photovoltaic project delivery & PV installation for contractors
`;

export const dynamic = "force-static";

function handleGet() {
  return new Response(TEXT, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export const GET = withoutCompany("fixedText", handleGet);
