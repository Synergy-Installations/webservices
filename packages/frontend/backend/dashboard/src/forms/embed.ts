/**
 * A questionnaire on the website of a company: which websites may show it,
 * the header that says so, and the code to copy. Pure, also for the
 * middleware.
 */
import { isObject, readText } from "../platform/inputs";

/** Pages with this first part open without a login, see addressRules.ts. */
export const FORM_PATH = "f";
/** The slim version, only the questionnaire. */
export const EMBED_PATH = "einbetten";

/** Routes a questionnaire asks; the locale only is the way to them. */
export const FORM_API = "/at-AT/api/forms";

/** Set by the middleware for these pages: the language of the questionnaire. */
export const FORM_HEADER = "x-own-form";

export const formPath = (company: string, slug: string): string =>
  `/${FORM_PATH}/${company}/${slug}`;
export const embedPath = (company: string, slug: string): string =>
  `${formPath(company, slug)}/${EMBED_PATH}`;

export const MAX_WEBSITES = 20;

const DOMAIN =
  /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}|xn--[a-z0-9-]{2,59})$/;

/**
 * „https://www.example.com/kontakt“ → "https://www.example.com": what a
 * browser compares. Null if it is no address of a website. Only https: a page
 * without it could be changed on its way.
 */
export function websiteOrigin(value: unknown): string | null {
  const text = readText(value).toLowerCase();
  if (!text || /\s/.test(text)) return null;
  let host: string;
  try {
    const url = new URL(/^[a-z]+:\/\//.test(text) ? text : `https://${text}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || url.port) return null;
    host = url.hostname;
  } catch {
    return null;
  }
  // Also no „*.“: whoever has one page there would let in all others.
  return DOMAIN.test(host) ? `https://${host}` : null;
}

/** With and without „www.“ it is the same website for everybody. */
export function withWww(origin: string): string[] {
  const host = origin.slice("https://".length);
  if (host.startsWith("www.")) return [origin, `https://${host.slice(4)}`];
  return host.split(".").length === 2
    ? [origin, `https://www.${host}`]
    : [origin];
}

/** Where a questionnaire may be shown: what the company listed, no more. */
export const allowedOrigins = (
  chosen: readonly string[],
  ofCompany: readonly string[]
): string[] =>
  Array.from(
    new Set(
      chosen
        .filter((origin) => ofCompany.includes(origin))
        .filter((origin) => websiteOrigin(origin) === origin)
        .flatMap(withWww)
    )
  );

/** The value of `Content-Security-Policy`; without origins only here. */
export const framePolicy = (origins: readonly string[]): string =>
  `frame-ancestors ${["'self'", ...origins].join(" ")}`;

/** All other pages: never inside somebody else's. */
export const NO_FRAMES = framePolicy([]);

/** Messages between the questionnaire and the page around it. */
export const EMBED_MESSAGE = "synergie-fragebogen";

/** What the frame tells the page around it. */
export interface FrameMessage {
  type: typeof EMBED_MESSAGE;
  height: number;
  /**
   * Something new began this many pixels below the top of the frame: go up to
   * it, if it is out of sight. Null: stay.
   */
  top: number | null;
}

/** Does a website that may show the questionnaire ask for its height? */
export const isAsking = (
  message: { origin: string; data: unknown },
  origins: readonly string[]
): boolean =>
  origins.includes(message.origin) &&
  isObject(message.data) &&
  message.data.type === EMBED_MESSAGE &&
  message.data.ask === true;

const escapeAttribute = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** Always works; a fixed height, with a scroll bar if it is too small. */
export const iframeCode = (address: string, title: string): string =>
  `<iframe src="${escapeAttribute(address)}" title="${escapeAttribute(
    title
  )}" style="width:100%;height:760px;border:0" loading="lazy"></iframe>`;

/**
 * The same with a small script: the frame gets as high as the questionnaire
 * and the page goes up to its beginning on every new page. It only listens to
 * its own frame and to the address the questionnaire comes from.
 */
export function scriptCode(address: string, title: string, id: string): string {
  const { origin } = new URL(address);
  const name = `fragebogen-${id.replace(/[^a-z0-9-]/gi, "")}`;
  return `<iframe id="${name}" src="${escapeAttribute(
    address
  )}" title="${escapeAttribute(
    title
  )}" style="width:100%;height:760px;border:0"></iframe>
<script>
(function () {
  var frame = document.getElementById("${name}");
  var isThere = false, tries = 0;
  window.addEventListener("message", function (event) {
    if (event.origin !== "${origin}" || event.source !== frame.contentWindow) return;
    var data = event.data;
    if (!data || data.type !== "${EMBED_MESSAGE}") return;
    isThere = true;
    if (data.height > 0 && data.height < 20000) frame.style.height = Math.ceil(data.height) + "px";
    var place = typeof data.top === "number" ? frame.getBoundingClientRect().top + data.top : 0;
    if (place < 0) window.scrollBy({ top: place - 80, behavior: "smooth" });
  });
  var timer = setInterval(function () {
    if (isThere || ++tries > 60) return clearInterval(timer);
    frame.contentWindow.postMessage({ type: "${EMBED_MESSAGE}", ask: true }, "${origin}");
  }, 500);
})();
</script>`;
}

/** How to put the code into a website, in two sentences each. */
export const EMBED_GUIDES = [
  {
    name: "WordPress",
    text: "Öffnen Sie die Seite im Editor, fügen Sie den Block „Individuelles HTML“ ein und kopieren Sie den Code hinein. Danach auf „Aktualisieren“ klicken.",
  },
  {
    name: "Wix",
    text: "Klicken Sie auf „Hinzufügen“, dann auf „Code einbetten“ und „HTML einbetten“, und fügen Sie den Code ein. Ziehen Sie das Feld so breit wie die Seite; Wix ändert die Höhe nicht von selbst, machen Sie es deshalb hoch genug.",
  },
  {
    name: "Webflow",
    text: "Ziehen Sie im Designer ein Element „Code Embed“ auf die Seite und fügen Sie den Code ein. Speichern und veröffentlichen, erst dann ist der Fragebogen zu sehen.",
  },
  {
    name: "Jimdo",
    text: "Klicken Sie auf „Element hinzufügen“, dann auf „Weitere Elemente“ und „Widget/HTML“, und fügen Sie den Code ein. Speichern Sie und schauen Sie sich die Seite in der Vorschau an.",
  },
] as const;
