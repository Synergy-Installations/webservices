/**
 * The words of the questionnaire itself, in both languages. What stands on
 * buttons can be changed per questionnaire. Pure.
 */
export const FORM_LANGUAGES = { de: "Deutsch", en: "Englisch" } as const;
export type FormLanguage = keyof typeof FORM_LANGUAGES;

export const isFormLanguage = (value: unknown): value is FormLanguage =>
  value === "de" || value === "en";

/** Locale of the pages and messages of the website. */
export const localeOf = (language: FormLanguage): string =>
  language === "en" ? "en" : "at-AT";

const DE = {
  // Buttons
  next: "Weiter",
  back: "Zurück",
  send: "Absenden",
  addFiles: "Dateien auswählen",
  yes: "Ja",
  no: "Nein",
  thanksButton: "Weiter zur Website",
  // Everything else
  sending: "Wird gesendet …",
  optional: "freiwillig",
  page: "Seite {page} von {pages}",
  required: "Bitte ausfüllen.",
  choose: "Bitte auswählen.",
  agree: "Bitte zustimmen, sonst dürfen wir die Anfrage nicht annehmen.",
  email: "Bitte eine gültige E-Mail-Adresse eintragen.",
  phone: "Bitte eine gültige Telefonnummer eintragen.",
  number: "Bitte eine Zahl eintragen.",
  min: "Mindestens {limit}.",
  max: "Höchstens {limit}.",
  step: "Bitte in Schritten von {limit}.",
  tooLong: "Bitte kürzer, höchstens {limit} Zeichen.",
  day: "Bitte einen Tag auswählen.",
  past: "Dieser Tag ist schon vorbei.",
  files: "Bitte mindestens eine Datei hochladen.",
  tooManyFiles: "Höchstens {limit} Dateien.",
  fileKind: "Diese Art von Datei geht hier nicht: {name}",
  fileSize: "Zu groß (höchstens {limit} MB): {name}",
  fileFailed: "Konnte nicht hochgeladen werden: {name}. Bitte noch einmal.",
  filesUploading: "Bitte warten, bis alles hochgeladen ist.",
  uploading: "Wird hochgeladen …",
  filesStay:
    "Ihre Dateien bleiben gespeichert, solange Ihre Anfrage besteht, und werden mit ihr gelöscht.",
  remove: "Entfernen",
  name: "Name",
  emailLabel: "E-Mail",
  phoneLabel: "Telefon",
  street: "Straße und Hausnummer",
  zip: "Postleitzahl",
  city: "Ort",
  privacy: "Datenschutzerklärung",
  privacyLink: "Mehr dazu: {link}",
  checkFields: "Bitte prüfen Sie die markierten Felder.",
  failed:
    "Das hat leider nicht geklappt. Ihre Angaben sind noch da. Bitte versuchen Sie es noch einmal.",
  tooFast:
    "Das ging sehr schnell. Bitte warten Sie kurz und senden Sie noch einmal.",
  tooMany:
    "Gerade kommen sehr viele Anfragen. Bitte versuchen Sie es später noch einmal.",
  dayFull:
    "Heute nehmen wir keine weiteren Anfragen an. Bitte versuchen Sie es morgen wieder oder melden Sie sich direkt bei uns.",
  thanksTitle: "Danke für Ihre Anfrage!",
  thanksText: "Wir melden uns so bald wie möglich bei Ihnen.",
  redirecting: "Sie werden weitergeleitet …",
  montageLoading: "Freie Termine werden gesucht …",
  montageNone:
    "Gerade ist kein freier Termin zu sehen. Senden Sie die Anfrage ohne Termin, wir melden uns bei Ihnen.",
  montageChosen: "Gewählt: {day}",
  montageTaken:
    "Ihre Anfrage ist angekommen. Der gewählte Termin war gerade nicht mehr frei, wir melden uns mit einem neuen.",
  montageBooked: "Ihr Termin am {day} ist eingetragen.",
  pvOpen: "Bitte planen Sie zuerst Ihre Anlage fertig.",
  // Only in the preview of the editor.
  pvTooNarrow:
    "PV-Konfigurator. Zum Ausprobieren bitte oben auf „Computer“ umschalten. Am Handy steht dort alles untereinander.",
  notHere: "Diesen Fragebogen gibt es nicht (mehr)",
  notHereText: "Bitte fragen Sie die Firma, von der Sie den Link haben.",
  trial: "Das ist nur ein Versuch: Es wird nichts gespeichert oder verschickt.",
  by: "Diese Anfrage geht an {company}.",
} as const;
export type FormTextKey = keyof typeof DE;

const EN: Record<FormTextKey, string> = {
  next: "Next",
  back: "Back",
  send: "Send",
  addFiles: "Choose files",
  yes: "Yes",
  no: "No",
  thanksButton: "Go to the website",
  sending: "Sending …",
  optional: "optional",
  page: "Page {page} of {pages}",
  required: "Please fill in this field.",
  choose: "Please choose an option.",
  agree: "Please agree, otherwise we may not accept the request.",
  email: "Please enter a valid email address.",
  phone: "Please enter a valid phone number.",
  number: "Please enter a number.",
  min: "At least {limit}.",
  max: "At most {limit}.",
  step: "Please use steps of {limit}.",
  tooLong: "Please shorten this to at most {limit} characters.",
  day: "Please choose a day.",
  past: "This day is already over.",
  files: "Please upload at least one file.",
  tooManyFiles: "At most {limit} files.",
  fileKind: "This kind of file is not possible here: {name}",
  fileSize: "Too large (at most {limit} MB): {name}",
  fileFailed: "Could not be uploaded: {name}. Please try again.",
  filesUploading: "Please wait until everything is uploaded.",
  uploading: "Uploading …",
  filesStay:
    "Your files are stored for as long as your request exists and are deleted along with it.",
  remove: "Remove",
  name: "Name",
  emailLabel: "Email",
  phoneLabel: "Phone",
  street: "Street and number",
  zip: "Postcode",
  city: "Town",
  privacy: "Privacy policy",
  privacyLink: "More about this: {link}",
  checkFields: "Please check the marked fields.",
  failed:
    "Sorry, that did not work. Your answers are still here. Please try again.",
  tooFast: "That was very quick. Please wait a moment and send it again.",
  tooMany:
    "We are receiving a lot of requests right now. Please try again later.",
  dayFull:
    "We cannot take any more requests today. Please try again tomorrow or contact us directly.",
  thanksTitle: "Thank you for your request!",
  thanksText: "We will get back to you as soon as possible.",
  redirecting: "You are being redirected …",
  montageLoading: "Looking for free appointments …",
  montageNone:
    "There is no free appointment right now. Send the request without one, we will get in touch with you.",
  montageChosen: "Chosen: {day}",
  montageTaken:
    "We have received your request. The appointment you chose has just been taken; we will get back to you with a new one.",
  montageBooked: "Your appointment on {day} is booked.",
  pvOpen: "Please finish planning your system first.",
  pvTooNarrow:
    "PV configurator. To try it out, please switch to “Computer” above. On a phone everything stands below each other.",
  notHere: "This questionnaire does not exist (any more)",
  notHereText: "Please ask the company that gave you the link.",
  trial: "This is only a trial: nothing is saved or sent.",
  by: "This request goes to {company}.",
};

const TEXTS: Record<FormLanguage, Record<FormTextKey, string>> = {
  de: DE,
  en: EN,
};

/** Texts a company can change itself. */
export const BUTTON_LABELS = {
  next: "Weiter",
  back: "Zurück",
  send: "Absenden",
  addFiles: "Dateien auswählen",
  yes: "Ja",
  no: "Nein",
  thanksButton: "Knopf auf der Dankeseite",
} as const satisfies Partial<Record<FormTextKey, string>>;
export type ButtonKey = keyof typeof BUTTON_LABELS;
export const BUTTON_KEYS = Object.keys(BUTTON_LABELS) as ButtonKey[];

export type FormWords = (
  key: FormTextKey,
  values?: Record<string, string | number>
) => string;

/** „{limit}“ and so on filled in; own texts of buttons first. */
export const formWords =
  (
    language: FormLanguage,
    buttons: Partial<Record<ButtonKey, string>> = {}
  ): FormWords =>
  (key, values = {}) =>
    (buttons[key as ButtonKey]?.trim() || TEXTS[language][key]).replace(
      /\{(\w+)\}/g,
      (whole, name: string) => (name in values ? String(values[name]) : whole)
    );

export const standardText = (language: FormLanguage, key: FormTextKey) =>
  TEXTS[language][key];
