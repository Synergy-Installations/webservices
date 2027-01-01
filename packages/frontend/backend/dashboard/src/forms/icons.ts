/** Pictures for the cards of a questionnaire: a small set, by name. Pure. */
export const FORM_ICONS = {
  haus: "Haus",
  dach: "Dach",
  flachdach: "Flachdach",
  fassade: "Gebäude",
  sonne: "Sonne",
  blitz: "Strom",
  batterie: "Speicher",
  auto: "Auto",
  stecker: "Stecker",
  flamme: "Heizung",
  waermepumpe: "Wärmepumpe",
  klima: "Klimaanlage",
  tropfen: "Wasser",
  boden: "Fußboden",
  baum: "Garten",
  werkzeug: "Werkzeug",
  kalender: "Kalender",
  kamera: "Foto",
  telefon: "Telefon",
  person: "Person",
  firma: "Firma",
  frage: "Weiß nicht",
  haken: "Haken",
} as const;
export type FormIcon = keyof typeof FORM_ICONS;

export const FORM_ICON_KEYS = Object.keys(FORM_ICONS) as FormIcon[];

export const isFormIcon = (value: unknown): value is FormIcon =>
  FORM_ICON_KEYS.includes(value as FormIcon);
