import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import SubscriptionSection from "@com.synergy/frontend-ui/billing/SubscriptionSection";
import { plan, subscriptionPage } from "./subscriptionPage";

const query = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/api/billing",
  async (importOriginal) => {
    const hooks = await importOriginal<Record<string, unknown>>();
    return {
      ...Object.fromEntries(
        Object.keys(hooks).map((name) => [
          name,
          () => [vi.fn(), { isLoading: false }],
        ])
      ),
      useGetSubscriptionQuery: () => ({
        data: { data: query.data },
        refetch: vi.fn(),
      }),
    };
  }
);

const text = () =>
  renderToStaticMarkup(createElement(SubscriptionSection))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

afterEach(() => vi.unstubAllGlobals());

describe("page „Abo“", () => {
  it("shows what is open, the plans and the test mode", () => {
    query.data = subscriptionPage;
    const shown = text();
    expect(shown).toContain("Testmodus");
    expect(shown).toContain("Jetzt bezahlen");
    expect(shown).toContain("Zahlungsart und Rechnungen");
    expect(shown).toContain("Paket wechseln");
    expect(shown).toContain("Kündigen");
  });

  it("says nothing about buying or paying in the apps", () => {
    query.data = subscriptionPage;
    vi.stubGlobal("window", {
      __SYNERGIE_APP__: true,
      location: { search: "" },
    });
    const shown = text();
    expect(shown).toContain("Mittel");
    expect(shown).toContain("5 von 5");
    expect(shown).not.toMatch(
      /€|zahl|rechnung|preis|paket|kündig|bestell|wechsel/i
    );
  });
});
