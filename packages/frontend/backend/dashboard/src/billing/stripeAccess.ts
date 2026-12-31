/**
 * Which payment service may be used here. Pure. No message ever contains a
 * key.
 *
 * A key for real money works only on the website itself: a copy on
 * somebody's computer or a preview must not even read with it.
 */
type Env = Readonly<Record<string, string | undefined>>;

export const isLiveWebsite = (env: Env): boolean =>
  env.VERCEL_ENV === "production" && env.NODE_ENV === "production";

/** Only while developing and in tests, whatever the variables say. */
export const isSimulationAllowed = (env: Env): boolean =>
  env.NODE_ENV !== "production" &&
  (!env.VERCEL_ENV || env.VERCEL_ENV === "development");

export const SERVICE_PROBLEMS = {
  missing:
    "Die Bezahlung ist noch nicht eingerichtet: Der Schlüssel von Stripe fehlt. „Auf Rechnung“ geht trotzdem.",
  liveOutside:
    "Hier steht ein Schlüssel für echtes Geld. Er wird nur auf der echten Website verwendet und hier gar nicht. Zum Ausprobieren braucht es einen Testschlüssel (sk_test_…).",
  unknown:
    "Der Schlüssel von Stripe hat eine unbekannte Form. Er beginnt mit sk_ oder rk_.",
} as const;
export type ServiceProblem = keyof typeof SERVICE_PROBLEMS;

export type ServiceAccess =
  | { kind: "stripe"; mode: "live" | "test"; key: string }
  | { kind: "simulated" }
  | { kind: "none"; problem: ServiceProblem };

export function serviceAccess(env: Env): ServiceAccess {
  if (
    isSimulationAllowed(env) &&
    /^(1|true|yes|ja)$/i.test(env.BILLING_SIMULATED?.trim() ?? "")
  ) {
    return { kind: "simulated" };
  }
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) return { kind: "none", problem: "missing" };
  const mode = /^(?:sk|rk)_(live|test)_\w+$/.exec(key)?.[1];
  if (mode === "test") return { kind: "stripe", mode, key };
  if (mode !== "live") return { kind: "none", problem: "unknown" };
  return isLiveWebsite(env)
    ? { kind: "stripe", mode, key }
    : { kind: "none", problem: "liveOutside" };
}
