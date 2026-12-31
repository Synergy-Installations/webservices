/**
 * The little formatting an answer of Claude may have: paragraphs, bold,
 * lists, links to our own pages. Everything else stays text; images and HTML
 * are never shown. Pure.
 */

export type Inline =
  | { type: "text"; text: string; bold?: boolean }
  | { type: "link"; text: string; href: string; bold?: boolean }
  | { type: "break" };

export type Block =
  | { type: "paragraph"; content: Inline[] }
  | { type: "list"; ordered: boolean; start: number; items: Inline[][] };

/** Only pages of ours: "/at-AT/contact", never another host or the API. */
export const isOwnPage = (href: string): boolean =>
  /^\/(?![/\\])[^\s\\]*$/.test(href) &&
  !/^\/(?:[^/]+\/)?api(?:\/|$)/.test(href);

/** 1: "!", 2: label, 3: address, 4: bold, 5: code. */
const MARK =
  /(!?)\[([^\]\n]*)\]\(\s*([^)\s]*)[^)\n]*\)|\*\*(?=\S)([\s\S]*?\S)\*\*|`([^`\n]+)`/;

function parseInline(text: string, bold = false): Inline[] {
  const parts: Inline[] = [];
  const add = (value: string) => {
    value.split("\n").forEach((line, index) => {
      if (index) parts.push({ type: "break" });
      if (line) parts.push({ type: "text", text: line, ...(bold && { bold }) });
    });
  };
  let rest = text;
  for (let found = MARK.exec(rest); found; found = MARK.exec(rest)) {
    add(rest.slice(0, found.index));
    const [all, image, label, href, strong, code] = found;
    if (strong !== undefined) parts.push(...parseInline(strong, true));
    else if (code !== undefined) add(code);
    else if (!image && isOwnPage(href) && label.trim()) {
      parts.push({ type: "link", text: label, href, ...(bold && { bold }) });
    } else add(label);
    rest = rest.slice(found.index + all.length);
  }
  add(rest);
  return parts;
}

/**
 * While the answer is still coming, its end may be half a mark: a bold word
 * without its end is shown bold already, half a link as its label.
 */
function closeOpenMarks(text: string): string {
  const closed = text
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*$/, "$1")
    .replace(/!?\[([^\]\n]*)$/, "$1")
    .replace(/\*$/, (star) => (/\*\*$/.test(text) ? star : ""));
  const lastBlock = closed.slice(closed.lastIndexOf("\n\n") + 1);
  if ((lastBlock.match(/\*\*/g) ?? []).length % 2 === 0) return closed;
  return /\*\*\s*$/.test(closed)
    ? closed.replace(/\*\*\s*$/, "")
    : `${closed.replace(/\s+$/, "")}**`;
}

const ITEM = /^\s*(?:([-*•])|(\d{1,3})[.)])\s+(.*)$/;

export function parseMarkdown(source: string, isStreaming = false): Block[] {
  const text = isStreaming ? closeOpenMarks(source) : source;
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const endParagraph = () => {
    const content = parseInline(paragraph.join("\n").trim());
    if (content.length) blocks.push({ type: "paragraph", content });
    paragraph = [];
  };
  let isInList = false;

  text.split(/\r?\n/).forEach((line) => {
    const item = ITEM.exec(line);
    if (item) {
      endParagraph();
      const ordered = item[2] !== undefined;
      const last = blocks[blocks.length - 1];
      const content = parseInline(item[3]);
      if (isInList && last?.type === "list" && last.ordered === ordered) {
        last.items.push(content);
      } else {
        blocks.push({
          type: "list",
          ordered,
          start: ordered ? Number(item[2]) : 1,
          items: [content],
        });
      }
      isInList = true;
      return;
    }
    // An empty line between two items does not end the list.
    if (!line.trim()) return endParagraph();
    const last = blocks[blocks.length - 1];
    if (isInList && /^\s{2,}/.test(line) && last?.type === "list") {
      last.items[last.items.length - 1].push(
        { type: "break" },
        ...parseInline(line.trim())
      );
      return;
    }
    isInList = false;
    if (/^\s*(?:```.*|[-*_]{3,})\s*$/.test(line)) return endParagraph();
    const heading = /^\s*#{1,6}\s+(.*?)\s*#*$/.exec(line);
    if (heading) {
      endParagraph();
      blocks.push({
        type: "paragraph",
        content: parseInline(heading[1].replace(/\*\*/g, ""), true),
      });
      return;
    }
    paragraph.push(line.replace(/^\s*>\s?/, "").trim());
  });
  endParagraph();
  return blocks;
}
