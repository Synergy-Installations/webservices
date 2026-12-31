/**
 * What pages may load, and from where. Pure, for the middleware.
 *
 * The browser only reports what does not fit, until `CSP_ENFORCE=true` is
 * set: then it refuses it. Who may show a page inside (`frame-ancestors`)
 * always counts; see forms/embed.ts.
 */

/** Browsers send here what did not fit. */
export const REPORT_PATH = "/at-AT/api/content-policy";

export interface PolicyInput {
  /** The host of the page, e.g. „synergie.cc“. */
  host: string;
  /** Public by design; names the address of Clerk. */
  clerkKey?: string;
  /** Addresses from the settings of the server; each may be missing. */
  origins: {
    /** Files go straight to the storage. */
    upload?: string;
    /** Where files are read from: only the host. */
    files?: (string | undefined)[];
    consent?: string;
  };
  isDevelopment?: boolean;
  /** Vercel puts its toolbar on previews. */
  isPreview?: boolean;
}

/** Files and pictures of the website. */
const ASSETS = "https://*.b-cdn.net";
/** Where files are uploaded to if nothing else is set (storage/bunny.ts). */
const UPLOAD = "https://upload.synergie.cc";
/** Clerk asks it whether somebody is a person. */
const CHALLENGES = "https://challenges.cloudflare.com";
const CLERK_ANYWHERE = "https://*.clerk.accounts.dev";
/** Only after consent, see ConsentGatedTracking.tsx. */
const GOOGLE_SCRIPTS = [
  "https://www.googletagmanager.com",
  "https://*.google-analytics.com",
  "https://www.googleadservices.com",
  "https://googleads.g.doubleclick.net",
];
const GOOGLE_DATA = [
  "https://www.googletagmanager.com",
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://*.doubleclick.net",
  "https://www.googleadservices.com",
  "https://pagead2.googlesyndication.com",
  "https://www.google.com",
  "https://google.com",
];
const TOOLBAR = "https://vercel.live";
/** Videos in the description of a step, see StepEditor.tsx. */
const VIDEOS = ["https://www.youtube-nocookie.com", "https://www.youtube.com"];

const originOf = (value: string | undefined): string | null => {
  if (!value) return null;
  try {
    const { protocol, origin } = new URL(
      /^https?:\/\//.test(value) ? value : `https://${value}`
    );
    return /^https?:$/.test(protocol) ? origin : null;
  } catch {
    return null;
  }
};

/** „pk_live_…“ is the host of Clerk in base64, with a „$“ at the end. */
export function clerkOrigin(key: string | undefined): string | null {
  const encoded = /^pk_(?:live|test)_([A-Za-z0-9+/=_-]+)$/.exec(key ?? "")?.[1];
  if (!encoded) return null;
  try {
    const host = atob(encoded).replace(/\$$/, "");
    return /^[a-z0-9.-]+$/i.test(host) ? originOf(host) : null;
  } catch {
    return null;
  }
}

/** The policy without `frame-ancestors`. */
export function contentPolicy({
  host,
  clerkKey,
  origins,
  isDevelopment,
  isPreview,
}: PolicyInput): string {
  const name = host.split(":")[0];
  const clerk = [
    clerkOrigin(clerkKey),
    // The own domain of a company has a Clerk address of its own.
    /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(name) ? `https://clerk.${name}` : null,
    CLERK_ANYWHERE,
  ];
  const files = [ASSETS, ...(origins.files ?? []).map(originOf)];
  const toolbar = isPreview ? [TOOLBAR] : [];
  const rules: Record<string, (string | null | false | undefined)[]> = {
    "default-src": ["'self'"],
    // Next, the JSON for search engines and Google write scripts into the
    // page; allowing only those would make every page wait for the server.
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      isDevelopment && "'unsafe-eval'",
      ...clerk,
      CHALLENGES,
      ...GOOGLE_SCRIPTS,
      ...toolbar,
    ],
    "style-src": ["'self'", "'unsafe-inline'", ...toolbar],
    // Pictures run nothing: those of Clerk, the map of the PV-Konfigurator
    // and whatever a text links to.
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "font-src": [
      "'self'",
      "data:",
      ...(isPreview ? [TOOLBAR, "https://assets.vercel.com"] : []),
    ],
    "media-src": ["'self'", "blob:", ...files],
    "connect-src": [
      "'self'",
      isDevelopment && "ws:",
      ...clerk,
      "https://clerk-telemetry.com",
      ...files,
      originOf(origins.upload) ?? UPLOAD,
      originOf(origins.consent),
      ...GOOGLE_DATA,
      ...(isPreview ? [TOOLBAR, "wss://ws-us3.pusher.com"] : []),
    ],
    "worker-src": ["'self'", "blob:"],
    "frame-src": [
      "'self'",
      "blob:",
      ...clerk,
      CHALLENGES,
      "https://www.googletagmanager.com",
      "https://td.doubleclick.net",
      ...VIDEOS,
      ...toolbar,
    ],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", ...clerk],
    "report-uri": [REPORT_PATH],
  };
  return Object.entries(rules)
    .map(
      ([rule, sources]) =>
        `${rule} ${Array.from(new Set(sources.filter(Boolean))).join(" ")}`
    )
    .join("; ");
}

/** Puts it on the answer. `frames` (`frame-ancestors …`) counts in any case. */
export function setContentPolicy(
  headers: Headers,
  frames: string,
  policy: string | null,
  isEnforced: boolean
): void {
  headers.set(
    "Content-Security-Policy",
    policy && isEnforced ? `${policy}; ${frames}` : frames
  );
  if (policy && !isEnforced) {
    headers.set("Content-Security-Policy-Report-Only", policy);
  }
}

const RULE = /^[a-z][a-z-]{2,30}$/;
/** Things without an address. */
const KEYWORD = /^(inline|eval|data|blob|wasm-eval|self|about|filesystem)$/;

/**
 * „script-src https://example.com“ from what a browser sent, else null. The
 * address of the page and what stands in it is not taken along. Whatever an
 * extension of the browser puts into the page is not ours.
 */
export function readPolicyReport(text: string): string | null {
  let report: unknown;
  try {
    report = (JSON.parse(text) as Record<string, unknown>)["csp-report"];
  } catch {
    return null;
  }
  if (!report || typeof report !== "object") return null;
  const {
    "effective-directive": effective,
    "violated-directive": violated,
    "blocked-uri": blocked,
  } = report as Record<string, unknown>;
  const rule = String(effective || violated || "").split(" ")[0];
  if (!RULE.test(rule) || typeof blocked !== "string") return null;
  if (KEYWORD.test(blocked)) return `${rule} ${blocked}`;
  if (!/^(https?|wss?):\/\//.test(blocked)) return null;
  try {
    const { protocol, host } = new URL(blocked);
    return host.length <= 100 ? `${rule} ${protocol}//${host}` : null;
  } catch {
    return null;
  }
}
