import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { languageToOpen } from "../../../../../../packages/frontend/ui/src/dashboard/shared/language/ownLanguage";

vi.mock("@com.synergy/frontend-shared-internationalization/routing", () => ({
  usePathname: vi.fn(),
  useRouter: vi.fn(),
}));

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("takes a person to their language once, then the address decides", () => {
  expect(languageToOpen("en", "de")).toBe("en");
  // Opened a German link on purpose.
  expect(languageToOpen("en", "de")).toBeNull();
});

it("stays where it already is right, also later in this tab", () => {
  expect(languageToOpen("de", "de")).toBeNull();
  expect(languageToOpen("de", "en")).toBeNull();
});

it("waits until the choice is known, and leaves guests without one alone", () => {
  expect(languageToOpen(undefined, "en")).toBeNull();
  expect(languageToOpen("de", "en")).toBe("de");
});

it("never runs in circles where nothing can be remembered", () => {
  vi.stubGlobal("sessionStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  });
  expect(languageToOpen("en", "de")).toBeNull();
});
