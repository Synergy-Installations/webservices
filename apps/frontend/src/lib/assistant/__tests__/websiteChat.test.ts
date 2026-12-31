// @vitest-environment jsdom
// No JSX here: the tests take the tsconfig of the app, which leaves it as it is.
import { NextIntlClientProvider } from "next-intl";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const place = vi.hoisted(() => ({ pathname: "/" }));
vi.mock(
  "@com.synergy/frontend-shared-internationalization/routing",
  async () => {
    const { createElement, forwardRef } = await import("react");
    return {
      usePathname: () => place.pathname,
      Link: forwardRef<HTMLAnchorElement, Record<string, unknown>>(
        function Link({ href, ...props }, ref) {
          return createElement("a", { ...props, ref, href: `/at-AT${href}` });
        }
      ),
    };
  }
);
vi.mock("next/dynamic", () => ({
  default: () =>
    function Whatsapp() {
      return h("p", null, "WhatsApp-Knopf");
    },
}));

import {
  type AssistantEvent,
  encodeEvent,
} from "@com.synergy/frontend-backend-dashboard/assistant/events";
import {
  cardFor,
  type Way,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/cards";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import { AssistantLauncher } from "@com.synergy/frontend-ui/websiteAssistant/AssistantLauncher";

const T = german.LandingPage.Assistant;

const wayCard = (way: Way) => cardFor({ kind: "way", way });
const requestCard = (concern: string, place: string) =>
  cardFor({ kind: "request", concern, place });

let root: Root;
let page: HTMLElement;
let isPhone = false;
const fetching = vi.fn();

const answer = (...events: AssistantEvent[]) =>
  new Response(events.map(encodeEvent).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });

/** What the three routes answer. */
const routes = {
  status: () => Promise.resolve(json({ open: true })),
  chat: () => Promise.resolve(answer({ type: "done" })),
  request: () => Promise.resolve(json({}, 201)),
};
const original = { ...routes };

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(routes, original);
  place.pathname = "/";
  isPhone = false;
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("max-width") ? isPhone : !isPhone,
  })) as any;
  fetching
    .mockReset()
    .mockImplementation((url: string) =>
      url.endsWith("/status")
        ? routes.status()
        : url.endsWith("/anfrage")
          ? routes.request()
          : routes.chat()
    );
  vi.stubGlobal("fetch", fetching);
  // What the questionnaire of the website remembers in this browser.
  vi.stubGlobal("localStorage", {
    getItem: (key: string) =>
      key.endsWith("submit-form-appointment") ? "Montag um acht" : null,
  });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const show = async (locale: "at-AT" | "en" = "at-AT") => {
  await act(async () =>
    root.render(
      h(NextIntlClientProvider, {
        locale,
        messages: (locale === "en" ? english : german) as any,
        onError: (error: Error) => {
          throw error;
        },
        children: h(AssistantLauncher),
      })
    )
  );
  await settle();
};
const button = (name: string) =>
  Array.from(page.querySelectorAll("button")).find(
    (entry) =>
      entry.getAttribute("aria-label") === name || entry.textContent === name
  );
const press = async (name: string) => {
  const found = button(name);
  if (!found) throw new Error(`no button ${name}`);
  await act(async () => found.click());
  await settle();
};
const type = (field: HTMLTextAreaElement | HTMLInputElement, value: string) =>
  act(async () => {
    const { set } = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(field),
      "value"
    )!;
    set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
/** For chunks that are loaded on the way: looks again until it is so. */
const until = async (isSo: () => boolean) => {
  for (let tries = 0; !isSo(); tries += 1) {
    if (tries > 400) throw new Error("never happened");
    await settle(10);
  }
};
const open = async (name = T.launcher.open) => {
  await press(name);
  await until(() => !!page.querySelector("textarea"));
};
const dialog = () => page.querySelector<HTMLElement>('[role="dialog"]')!;
const ask = async (text: string) => {
  await type(dialog().querySelector("textarea")!, text);
  await press("Senden");
};
const bodies = (end: string) =>
  fetching.mock.calls
    .filter(([url]) => url.endsWith(end))
    .map(([, init]) => JSON.parse(init.body));

// The first test loads the chat and with it everything it needs.
vi.setConfig({ testTimeout: 20_000 });

describe("the corner at the bottom right", () => {
  it("asks once whether the assistant may answer, and sends nothing else", async () => {
    await show();
    expect(button(T.launcher.open)).toBeDefined();
    expect(page.textContent).not.toContain("WhatsApp-Knopf");
    await open();
    expect(fetching.mock.calls.map(([url]) => url)).toEqual([
      "/at-AT/api/website-assistent/status",
    ]);
    expect(document.cookie).toBe("");
  });

  it.each([
    ["switched off or used up", () => Promise.resolve(json({ open: false }))],
    ["broken", () => Promise.resolve(json({}, 500))],
    ["out of reach", () => Promise.reject(new TypeError("offline"))],
  ])("is the WhatsApp button while it is %s", async (_name, status) => {
    routes.status = status;
    await show();
    expect(page.textContent).toBe("WhatsApp-Knopf");
  });

  it("stays empty until it is known", async () => {
    routes.status = () => new Promise(() => {});
    await show();
    expect(page.textContent).toBe("");
  });

  it("does not float above the questionnaires on a phone", async () => {
    await show();
    expect(button(T.launcher.open)!.className).toMatch(/(^| )fixed( |$)/);
    place.pathname = "/pv-konfigurator";
    await show();
    const { className } = button(T.launcher.open)!;
    expect(className).not.toMatch(/(^| )fixed( |$)/);
    expect(className).toContain("sm:fixed");
  });
});

describe("the chat", () => {
  it("says that it is an AI and where the text goes, before anything is sent", async () => {
    await show();
    await open();
    const text = dialog().textContent!;
    expect(text).toContain(
      "Ich bin der digitale Assistent von SYNERGIE, eine KI."
    );
    expect(text).toContain("können falsch sein");
    expect(text).toContain("Anthropic (USA)");
    expect(dialog().querySelector('a[href="/at-AT/datenschutz"]')).toBeTruthy();
    expect(
      dialog().querySelector('a[href="https://wa.me/436642448742"]')
    ).toBeTruthy();
  });

  it("answers, and shows cards below the text", async () => {
    routes.chat = () =>
      Promise.resolve(
        answer(
          { type: "card", card: wayCard("pv-konfigurator") },
          { type: "card", card: wayCard("telefon") },
          { type: "text", text: "Das rechnet der " },
          { type: "text", text: "PV-Konfigurator." },
          { type: "done" }
        )
      );
    await show();
    await open();
    await ask("Was kostet das?");
    expect(bodies("/website-assistent")).toEqual([
      {
        messages: [{ role: "user", text: "Was kostet das?" }],
        locale: "at-AT",
        page: window.location.pathname,
      },
    ]);
    const text = dialog().textContent!;
    expect(text.indexOf("Das rechnet der PV-Konfigurator.")).toBeLessThan(
      text.indexOf(T.ways["pv-konfigurator"].text)
    );
    expect(
      dialog().querySelector('a[href="/at-AT/pv-konfigurator"]')
    ).toBeTruthy();
    expect(dialog().querySelector('a[href^="tel:+43664"]')).toBeTruthy();
  });

  it("names the source of a funding and how old it is", async () => {
    const source = {
      measure: "Tausch der Heizung",
      agency: "Musterland",
      link: "https://example.com/foerderung",
      asOf: "2026-12-01",
    };
    routes.chat = () =>
      Promise.resolve(
        answer(
          {
            type: "card",
            card: cardFor({ kind: "funding", sources: [source] }),
          },
          { type: "done" }
        )
      );
    await show();
    await open();
    await ask("Förderung?");
    const link = dialog().querySelector(`a[href="${source.link}"]`)!;
    expect(link.textContent).toContain("Musterland: Tausch der Heizung");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(dialog().textContent).toContain("1. Dezember 2026");
  });

  it("keeps the conversation when it is closed, and gives the focus back", async () => {
    routes.chat = () =>
      Promise.resolve(
        answer({ type: "text", text: "Gerne." }, { type: "done" })
      );
    await show();
    await open();
    await ask("Hallo");
    await act(async () => {
      dialog().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      );
    });
    expect(dialog().className).toMatch(/(^| )hidden( |$)/);
    expect(document.activeElement).toBe(button(T.launcher.open));
    await press(T.launcher.open);
    expect(dialog().className).not.toMatch(/(^| )hidden( |$)/);
    expect(dialog().textContent).toContain("Gerne.");
    await press(T.restart);
    expect(dialog().textContent).not.toContain("Gerne.");
    expect(dialog().textContent).toContain(T.welcome);
  });

  it("closes on a phone when a link leads to another page", async () => {
    isPhone = true;
    routes.chat = () =>
      Promise.resolve(
        answer(
          { type: "card", card: wayCard("kontaktformular") },
          { type: "done" }
        )
      );
    await show();
    await open();
    await ask("Kontakt?");
    const link = dialog().querySelector<HTMLElement>(
      'a[href="/at-AT/kontakt"]'
    );
    link!.addEventListener("click", (event) => event.preventDefault());
    await act(async () => link!.click());
    expect(dialog().className).toMatch(/(^| )hidden( |$)/);
  });

  it("names WhatsApp when the limit is reached", async () => {
    routes.chat = () => Promise.resolve(json({}, 429));
    await show();
    await open();
    await ask("Hallo");
    expect(dialog().textContent).toContain("Die Grenze für den Assistenten");
    expect(
      dialog().querySelectorAll('a[href="https://wa.me/436642448742"]')
    ).toHaveLength(2);
  });

  it("is English on the English site", async () => {
    await show("en");
    await open(english.LandingPage.Assistant.launcher.open);
    expect(dialog().textContent).toContain("I am the digital assistant");
    expect(dialog().textContent).not.toMatch(/Datenschutz|können/);
    expect(fetching.mock.calls[0][0]).toBe("/en/api/website-assistent/status");
  });
});

describe("the form in the chat", () => {
  const showForm = async () => {
    routes.chat = () =>
      Promise.resolve(
        answer(
          { type: "text", text: "Ich habe das Formular ausgefüllt." },
          { type: "card", card: requestCard("Angebot für 30 kWp", "Baden") },
          { type: "done" }
        )
      );
    await show();
    await open();
    await ask("Bitte ein Angebot");
    return dialog().querySelector<HTMLFormElement>("[data-form] form")!;
  };
  const field = (form: HTMLElement, name: string) =>
    form.querySelector<HTMLInputElement>(`input[autocomplete="${name}"]`)!;
  const fill = async (form: HTMLElement) => {
    await type(field(form, "name"), "Eva Muster");
    await type(field(form, "email"), "eva@example.com");
    await type(field(form, "tel"), "+43 123 456");
  };
  const consent = (form: HTMLElement) =>
    act(async () =>
      form.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click()
    );

  it("is filled in with the concern and sends nothing by itself", async () => {
    const form = await showForm();
    expect(form.querySelector("textarea")!.value).toBe("Angebot für 30 kWp");
    expect(field(form, "address-level2").value).toBe("Baden");
    expect(field(form, "name").value).toBe("");
    expect(bodies("/anfrage")).toEqual([]);
  });

  it("needs a concern, contact data and consent", async () => {
    const form = await showForm();
    await type(form.querySelector("textarea")!, " ");
    await press(T.contact.send);
    expect(form.textContent).toContain(T.contact.errors.message);
    await type(form.querySelector("textarea")!, "Angebot");
    await fill(form);
    await press(T.contact.send);
    expect(form.textContent).toContain(T.contact.errors.consent);
    expect(bodies("/anfrage")).toEqual([]);
  });

  it("sends what the visitor sees, not to Claude", async () => {
    const form = await showForm();
    await fill(form);
    await consent(form);
    await press(T.contact.send);
    await until(() => dialog().textContent!.includes(T.contact.sentTitle));
    const [sent] = bodies("/anfrage");
    expect(sent).toMatchObject({
      contact: {
        name: "Eva Muster",
        email: "eva@example.com",
        phone: "+43 123 456",
        address: "Baden",
        message: "Angebot für 30 kWp",
      },
      consent: true,
      locale: "at-AT",
    });
    expect(JSON.stringify(sent.data)).toContain("Eva");
    expect(JSON.stringify(sent.data)).not.toContain("Montag um acht");
    // The next question tells Claude nothing of it.
    await ask("Danke");
    expect(JSON.stringify(bodies("/website-assistent"))).not.toContain("Eva");
  });

  it("keeps everything typed if sending fails", async () => {
    routes.request = () => Promise.resolve(json({}, 500));
    const form = await showForm();
    await fill(form);
    await consent(form);
    await press(T.contact.send);
    await until(() => form.textContent!.includes(T.contact.errors.send));
    expect(field(form, "name").value).toBe("Eva Muster");
  });
});
