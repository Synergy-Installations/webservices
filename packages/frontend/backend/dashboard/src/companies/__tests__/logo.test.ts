import { describe, expect, it } from "vitest";
import { checkLogo, MAX_LOGO_BYTES } from "../logo";
import {
  initialsOf,
  isLogoForMails,
  LOGO_NAME,
  logoPath,
} from "../logoAddress";
import { cleanSvg } from "../svg";

const svg = (inside: string, attributes = 'viewBox="0 0 10 10"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${inside}</svg>`;
const DOT = '<circle cx="5" cy="5" r="4"/>';

const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(60);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
};

describe("an SVG somebody uploads", () => {
  it("keeps what a drawing needs", () => {
    const drawing = svg(
      `<defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/></linearGradient>` +
        `<style>.b,.c{fill:#123456;stroke:none}</style></defs>` +
        `<g transform="translate(1 2)"><path class="b" d="M0 0L5 5"/>` +
        `<use xlink:href="#a"/><rect style="fill:url(#a);opacity:.5" width="3" height="3"/></g>`
    );
    expect(cleanSvg(drawing)).toBe(drawing.replace("xlink:href", "href"));
  });

  it("drops everything that runs, loads or links", () => {
    const dangerous = [
      "<script>alert(1)</script>",
      '<script href="https://example.com/a.js"/>',
      '<foreignObject><iframe src="https://example.com"></iframe></foreignObject>',
      '<image href="https://example.com/a.png"/>',
      '<a href="javascript:alert(1)"><text>x</text></a>',
      '<animate attributeName="href" to="javascript:alert(1)"/>',
      '<use href="https://example.com/a.svg#b"/>',
      '<use href="data:image/svg+xml,x"/>',
      '<path onload="alert(1)" d="M0 0"/>',
      "<path onclick='alert(1)' d=\"M0 0\"/>",
      '<path style="fill:url(https://example.com/x)" d="M0 0"/>',
      '<path fill="url(//example.com/x)" d="M0 0"/>',
      "<style>@import url(https://example.com/a.css);</style>",
      "<style>path{background:url(https://example.com/a)}</style>",
      "<style>path{fill:u\\72l(https://example.com/a)}</style>",
      "<style><![CDATA[</style><script>alert(1)</script>]]></style>",
      '<path d="M0 0" id="&quot;><script>alert(1)</script>"/>',
      "<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>",
    ];
    for (const part of dangerous) {
      const clean = cleanSvg(svg(part + DOT));
      expect(clean, part).not.toBeNull();
      expect(clean, part).toContain("<circle");
      expect(clean, part).not.toMatch(
        /<script|<iframe|<image|<a[\s>]|<animate|example\.com|javascript|\son\w+=|@import|data:/i
      );
    }
  });

  it("does not follow names the file makes up", () => {
    const clean = cleanSvg(
      `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>"><!ENTITY f SYSTEM "file:///etc/passwd">]>` +
        svg(`<text x="&x;" y="1">&x;&f;</text>`)
    );
    expect(clean).toBe(svg(`<text y="1"></text>`));
  });

  it("is refused if it is no picture", () => {
    for (const wrong of [
      "",
      "Hallo",
      "<html><svg/></html>",
      svg(""),
      svg("<script>1</script>"),
      `<svg ${DOT}`,
      `<svg>${DOT}`,
      `<svg><g>${DOT}</svg>`,
      `<svg>${DOT}<!-- `,
      `<svg:svg>${DOT}</svg:svg>`,
      `<svg>${"<g>".repeat(100)}${DOT}${"</g>".repeat(100)}</svg>`,
    ]) {
      expect(cleanSvg(wrong), wrong.slice(0, 40)).toBeNull();
    }
  });

  it("takes no time for files that are made to take long", () => {
    const start = Date.now();
    for (const slow of [
      '<a"'.repeat(75_000),
      `<svg ${"a".repeat(299_000)}>`,
      `<svg><style>${"/*".repeat(149_000)}</style></svg>`,
      `<svg>${"&".repeat(290_000)}</svg>`,
      `<svg a${" ".repeat(290_000)}>`,
    ]) {
      cleanSvg(slow);
    }
    expect(Date.now() - start).toBeLessThan(2_000);
  });
});

describe("a logo", () => {
  it("counts by what is in the file", () => {
    const good = checkLogo(png(200, 80));
    expect(good).toMatchObject({ value: { type: "image/png" } });
    expect("value" in good && good.value.name).toMatch(LOGO_NAME);
    expect(
      checkLogo(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1]))
    ).toMatchObject({ value: { type: "image/jpeg" } });
    const cleaned = checkLogo(
      Buffer.from(svg(`${DOT}<script>alert(1)</script>`))
    );
    expect("value" in cleaned && cleaned.value.bytes.toString()).toBe(svg(DOT));
  });

  it("is refused in one sentence", () => {
    for (const wrong of [
      Buffer.alloc(0),
      Buffer.from("GIF89a"),
      Buffer.from("<html></html>"),
      png(0, 10),
      png(9000, 10),
      Buffer.alloc(MAX_LOGO_BYTES + 1),
      Buffer.from(svg("")),
    ]) {
      expect(checkLogo(wrong)).toEqual({ error: expect.any(String) });
    }
  });

  it("has an address made of its content", () => {
    expect(logoPath("abc", "0123456789abcdef.png")).toBe(
      "/at-AT/api/company-logo/abc/0123456789abcdef.png"
    );
    for (const none of ["", null, "../x.png", "/brand/x.svg"]) {
      expect(logoPath("abc", none)).toBeNull();
    }
    expect(isLogoForMails("0123456789abcdef.png")).toBe(true);
    expect(isLogoForMails("0123456789abcdef.svg")).toBe(false);
  });

  it("is replaced by two letters", () => {
    expect(initialsOf("Holz Muster GmbH")).toBe("HM");
    expect(initialsOf("öko-Bau")).toBe("ÖB");
    expect(initialsOf("  ")).toBe("");
  });
});
