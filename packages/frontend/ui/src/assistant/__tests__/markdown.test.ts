import { describe, expect, it } from "vitest";
import { isOwnPage, parseMarkdown } from "../markdown";

const text = (value: string) => ({ type: "text", text: value });
const bold = (value: string) => ({ type: "text", text: value, bold: true });
/** What a reader sees, without the structure. */
const plain = (source: string, isStreaming?: boolean) =>
  parseMarkdown(source, isStreaming)
    .map((block) =>
      block.type === "list"
        ? block.items.map((item) => `- ${line(item)}`).join("\n")
        : line(block.content)
    )
    .join("\n\n");
const line = (parts: any[]) =>
  parts.map((part) => (part.type === "break" ? "\n" : part.text)).join("");

describe("parseMarkdown", () => {
  it("knows paragraphs, bold, lists and links", () => {
    expect(
      parseMarkdown(
        "Zwei **neue** Nachrichten:\n\n- von Eva\n- von [Max](/dashboard/submits/1)\n\n1. eins\n2. zwei\nEnde"
      )
    ).toEqual([
      {
        type: "paragraph",
        content: [text("Zwei "), bold("neue"), text(" Nachrichten:")],
      },
      {
        type: "list",
        ordered: false,
        start: 1,
        items: [
          [text("von Eva")],
          [
            text("von "),
            { type: "link", text: "Max", href: "/dashboard/submits/1" },
          ],
        ],
      },
      {
        type: "list",
        ordered: true,
        start: 1,
        items: [[text("eins")], [text("zwei")]],
      },
      { type: "paragraph", content: [text("Ende")] },
    ]);
  });

  it.each([
    ["[hier](https://example.com)", "hier"],
    ["[hier](//example.com)", "hier"],
    ["[hier](/\\example.com)", "hier"],
    ["[hier](javascript:alert(1))", "hier)"],
    ["[hier](data:text/html,x)", "hier"],
    ["[hier](/api/dashboard/settings)", "hier"],
    ["![Bild](/bild.png)", "Bild"],
    ["![x](https://example.com/?a=geheim)", "x"],
  ])("makes no link and no image of %s", (source, shown) => {
    const blocks = parseMarkdown(source);
    expect(JSON.stringify(blocks)).not.toContain('"link"');
    expect(plain(source)).toBe(shown);
  });

  it("leaves HTML as text", () => {
    expect(plain('<img src=x onerror="x()">')).toBe(
      '<img src=x onerror="x()">'
    );
  });

  it("makes something simple of what we did not ask for", () => {
    expect(parseMarkdown("## Titel\nText\n---\n> Zitat")).toEqual([
      { type: "paragraph", content: [bold("Titel")] },
      { type: "paragraph", content: [text("Text")] },
      { type: "paragraph", content: [text("Zitat")] },
    ]);
    expect(plain("5 * 3 * 2 und a*b")).toBe("5 * 3 * 2 und a*b");
  });

  it("keeps a list together over empty lines", () => {
    expect(parseMarkdown("1. a\n\n2. b\n\n3. c")).toHaveLength(1);
  });

  it.each([
    ["Das ist **wich", "Das ist wich", true],
    ["Das ist **", "Das ist ", false],
    ["Das ist *", "Das ist ", false],
    ["Siehe [Kont", "Siehe Kont", false],
    ["Siehe [Kontakt](/at-A", "Siehe Kontakt", false],
    ["Fertig **ja**", "Fertig ja", true],
  ])("shows no half marks while it comes: %s", (source, shown, isBold) => {
    expect(plain(source, true).trim()).toBe(shown.trim());
    expect(JSON.stringify(parseMarkdown(source, true)).includes("bold")).toBe(
      isBold
    );
  });
});

describe("isOwnPage", () => {
  it.each(["/", "/at-AT/contact", "/dashboard/submits/1?tab=x#y"])(
    "%s is ours",
    (href) => expect(isOwnPage(href)).toBe(true)
  );
  it.each(["", "contact", "//x", "/ x", "/api", "/at-AT/api/x", "mailto:a"])(
    "%j is not",
    (href) => expect(isOwnPage(href)).toBe(false)
  );
});
