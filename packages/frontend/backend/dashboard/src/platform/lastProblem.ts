/**
 * What „Hilfe“ sends along if the person asks the operator: the page they
 * were on and the code of the last error. Only in this tab, for the browser.
 * Never contents: ids and everything typed are left out.
 */
const PAGE = "hilfe.seite";
const PROBLEM = "hilfe.fehler";
/** An older error has nothing to do with the question. */
const FRESH_MS = 30 * 60 * 1000;
const HELP = "/dashboard/hilfe";

const storage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Switched off in this browser.
    return null;
  }
};

function keep(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    // Full or not allowed: then the operator has to ask.
  }
}

const read = (key: string): string => {
  try {
    return storage()?.getItem(key) ?? "";
  } catch {
    return "";
  }
};

/** Called on every page of the dashboard. */
export function notePage(path: string): void {
  if (!path.startsWith("/dashboard") || path.startsWith(HELP)) return;
  keep(PAGE, path);
}

/** Where the person was before they opened „Hilfe“. */
export const lastPage = (): string => read(PAGE);

/** „submits/64ab…/steps?x=1“ → „submits/…/steps“ */
export const withoutIds = (url: string): string =>
  url
    .split(/[?#]/)[0]
    .split("/")
    .map((part) =>
      /^[A-Za-z][A-Za-z-]{0,39}$/.test(part) || !part ? part : "…"
    )
    .join("/");

const codeOf = (data: unknown): string => {
  const { code, error } = (data ?? {}) as { code?: unknown; error?: unknown };
  // A sentence may name something of the company: only codes.
  const found = [code, error].find(
    (value) => typeof value === "string" && /^[A-Z][A-Z_]{2,39}$/.test(value)
  );
  return typeof found === "string" ? found : "";
};

/** Called with every answer that was an error. */
export function noteProblem(
  { method = "GET", url }: { method?: string; url: string },
  error: { status?: unknown; data?: unknown },
  now = new Date()
): void {
  // Nobody signed in, or looked for something that is not there.
  if (error.status === 401 || error.status === 404) return;
  const text = [
    String(error.status ?? "ERROR"),
    codeOf(error.data),
    method,
    withoutIds(url),
  ]
    .filter(Boolean)
    .join(" ");
  keep(PROBLEM, JSON.stringify({ text, at: now.getTime() }));
}

/** „500 PUT dashboard/submits/…/steps“, or empty. */
export function lastProblem(now = new Date()): string {
  try {
    const { text, at } = JSON.parse(read(PROBLEM)) as {
      text: string;
      at: number;
    };
    return now.getTime() - at < FRESH_MS ? text : "";
  } catch {
    return "";
  }
}
