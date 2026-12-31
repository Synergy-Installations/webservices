import type { GatewayMode } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import { useT } from "../shared/language/useT";

const TEXTS: Record<Exclude<GatewayMode, "live">, string> = {
  test: "Testmodus: Hier fließt kein echtes Geld. Bezahlen geht nur mit den Testkarten von Stripe.",
  simulated:
    "Testmodus: Die Bezahlung ist nur gespielt. Es fließt kein Geld, und nichts geht an Stripe.",
};

/** On every page about money, so that nobody mistakes a trial for the real thing. */
export const TestModeNotice = ({ mode }: { mode: GatewayMode | null }) => {
  const t = useT();
  return mode === "test" || mode === "simulated" ? (
    <p
      role="note"
      className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900"
    >
      {t(TEXTS[mode])}
    </p>
  ) : null;
};

export default TestModeNotice;
