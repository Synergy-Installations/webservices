import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_COMPANY } from "../../platform/company";
import { lines, markup } from "../html";
import { htmlToPdf, loadsFromOutside } from "../htmlToPdf";
import { documentFooter, documentPage, photos, table } from "../layout";
import { loadLogo } from "../logo";

const COMPANY = {
  ...EMPTY_COMPANY,
  name: "Muster & Söhne GmbH",
  street: "Musterstraße 1",
  postalCode: "1000",
  city: "Musterstadt",
  uid: "ATU12345678",
  bank: "Musterbank",
  iban: "AT611904300234573201",
};
const PIXEL = "data:image/png;base64,iVBORw0KGgo=";
const EVIL = `<img src="https://evil.example/x.png" onerror="alert(1)">`;

const page = (over = {}) =>
  documentPage({
    title: "Angebot 2027-004",
    company: COMPANY,
    logo: null,
    body: markup`<p>Text</p>`,
    ...over,
  });

describe("markup", () => {
  it("escapes values, not the template", () => {
    const inner = markup`<b>${"a&b"}</b>`;
    expect(
      markup`<p title="${'"x"'}">${EVIL}${[1, inner]}${null}${false}</p>`.toString()
    ).toBe(
      '<p title="&quot;x&quot;">&lt;img src=&quot;https://evil.example/x.png&quot; onerror=&quot;alert(1)&quot;&gt;1<b>a&amp;b</b></p>'
    );
    expect(lines(" a\nb<c ").toString()).toBe("a<br>b&lt;c");
  });
});

describe("documentPage", () => {
  it("has letterhead, address, facts and body", () => {
    const source = page({
      recipient: ["Maria Muster", " ", "Beispielweg 2"],
      facts: [["Datum", "04.01.2027"]],
    });
    expect(source.startsWith("<!DOCTYPE html>")).toBe(true);
    for (const text of [
      "Muster &amp; Söhne GmbH",
      "1000 Musterstadt",
      "<div>Maria Muster</div>",
      "<th>Datum</th><td>04.01.2027</td>",
      "<h1>Angebot 2027-004</h1>",
      "<p>Text</p>",
    ]) {
      expect(source).toContain(text);
    }
    expect(source).not.toContain("<div> </div>");
  });

  it("works while the Firmendaten are empty", () => {
    expect(page({ company: EMPTY_COMPANY })).not.toContain(
      'class="letterhead"'
    );
    expect(documentFooter(EMPTY_COMPANY)).toContain("totalPages");
  });

  it("loads nothing from outside, whatever is typed in", () => {
    const source = page({
      title: EVIL,
      company: { ...COMPANY, name: EVIL, street: "<script>alert(1)</script>" },
      logo: PIXEL,
      recipient: [EVIL],
      facts: [[EVIL, EVIL]],
      body: markup`${lines(EVIL)}${table({
        columns: [{ label: EVIL, width: "1mm;background:url(x)" }],
        rows: [[EVIL]],
        sums: [[EVIL, EVIL]],
      })}${photos([
        { dataUri: "https://evil.example/x.png" },
        { dataUri: PIXEL, caption: EVIL },
      ])}`,
    });
    expect(loadsFromOutside(source)).toBe(false);
    expect(source.match(/<img /g)).toHaveLength(2);
    expect(source).toContain("default-src &#39;none&#39;");
  });
});

describe("documentFooter", () => {
  it("has the company and the page numbers", () => {
    const footer = documentFooter(COMPANY);
    expect(footer).toContain("UID ATU12345678");
    expect(footer).toContain("IBAN AT61 1904 3002 3457 3201");
    expect(footer).toMatch(/class="pageNumber".*von.*class="totalPages"/);
  });
});

describe("table", () => {
  it("puts numbers and sums at the right", () => {
    const source = table({
      columns: [
        { label: "Was", width: "80mm" },
        { label: "Preis", align: "right" },
      ],
      rows: [["Montage", "100,00 €"]],
      sums: [["Gesamt", "120,00 €"]],
    }).toString();
    expect(source).toContain('style="width:80mm">Was');
    expect(source).toContain('<td class="right">100,00 €</td>');
    expect(source).toContain('colspan="1">Gesamt</td>');
  });
});

describe("loadsFromOutside", () => {
  it.each([
    ["<script>x</script>"],
    ["<iframe srcdoc='x'></iframe>"],
    ['<link rel="stylesheet" href="x.css">'],
    ['<img src="https://example.com/x.png">'],
    ["<img src=//example.com/x.png>"],
    ['<img src="file:///etc/passwd">'],
    ['<p onclick="x()">a</p>'],
    ["<style>@import 'x';</style>"],
    ["<style>p{background:url(x)}</style>"],
    ['<p style="background:url(x)">a</p>'],
  ])("sees %s", (source) => {
    expect(loadsFromOutside(source)).toBe(true);
  });

  it("lets text and own pictures through", () => {
    expect(loadsFromOutside(`<img src="${PIXEL}"><p>online = gut</p>`)).toBe(
      false
    );
  });
});

describe("htmlToPdf", () => {
  beforeEach(() => {
    vi.stubEnv("GOTENBERG_URL", "https://pdf.example.com/");
    vi.stubEnv("GOTENBERG_API_KEY", "geheim");
  });
  afterEach(() => vi.unstubAllEnvs());

  const answering = (response: () => Response) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const load = (async (url: unknown, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return response();
    }) as typeof fetch;
    return { calls, load };
  };

  it("sends page and footer and returns the PDF", async () => {
    const { calls, load } = answering(() => new Response("%PDF-1.7 …"));
    const pdf = await htmlToPdf(
      { html: page(), footer: documentFooter(COMPANY) },
      { fetch: load }
    );
    expect(pdf.toString("utf8")).toBe("%PDF-1.7 …");
    const { url, init } = calls[0];
    expect(url).toBe("https://pdf.example.com/forms/chromium/convert/html");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer geheim"
    );
    const form = init.body as FormData;
    expect(form.getAll("files").map((file) => (file as File).name)).toEqual([
      "index.html",
      "footer.html",
    ]);
    expect(form.get("paperWidth")).toBe("8.27");
    expect(form.get("landscape")).toBe("false");
  });

  it.each([
    ["not_available", () => new Response("", { status: 401 })],
    ["no_answer", () => new Response("", { status: 500 })],
    ["no_answer", () => new Response("<html>Gateway</html>")],
    [
      "no_answer",
      () => {
        throw new DOMException("too slow", "TimeoutError");
      },
    ],
  ])("says %s in German", async (reason, response) => {
    const { load } = answering(response);
    await expect(
      htmlToPdf({ html: page() }, { fetch: load })
    ).rejects.toMatchObject({
      reason,
      status: 503,
      message: expect.stringContaining("PDF"),
    });
  });

  it("sends nothing that loads from outside, and nothing without a server", async () => {
    const { calls, load } = answering(() => new Response("%PDF-"));
    await expect(
      htmlToPdf({ html: "<script></script>" }, { fetch: load })
    ).rejects.toMatchObject({ reason: "unsafe" });
    vi.stubEnv("GOTENBERG_URL", "");
    await expect(
      htmlToPdf({ html: page() }, { fetch: load })
    ).rejects.toMatchObject({ reason: "not_available" });
    expect(calls).toHaveLength(0);
  });
});

describe("loadLogo", () => {
  const LOGO = "/brand/synergie-logo-farbe.svg";
  const svg = () =>
    new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });

  it("makes the logo part of the page", async () => {
    const load = vi.fn(async (_url: unknown) => svg());
    expect(
      await loadLogo(LOGO, "https://example.com", load as typeof fetch)
    ).toBe(`data:image/svg+xml;base64,${btoa("<svg/>")}`);
    expect(String(load.mock.calls[0][0])).toBe(`https://example.com${LOGO}`);
  });

  it("loads only our logos and works without", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const load = vi.fn(async () => new Response("", { status: 404 }));
    const from = (path: string) =>
      loadLogo(path, "https://example.com", load as unknown as typeof fetch);
    expect(await from("https://evil.example/x.svg")).toBeNull();
    expect(await from("")).toBeNull();
    expect(load).not.toHaveBeenCalled();
    expect(await from(LOGO)).toBeNull();
    load.mockRejectedValue(new Error("down"));
    expect(await from(LOGO)).toBeNull();
    log.mockRestore();
  });
});
