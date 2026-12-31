/**
 * Cleans an SVG someone uploaded: the picture is written anew from the few
 * elements and attributes a drawing needs. Nothing that runs, loads or links
 * is among them, so none of it can be left over. Pure.
 *
 * A list of what is allowed instead of what is dangerous: what is missing
 * here is only missing in the picture.
 */

const ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "symbol",
  "use",
  "title",
  "desc",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "pattern",
  "style",
]);

const DRAWN = /^(path|rect|circle|ellipse|line|polyline|polygon|text|use)$/;

/** Looks: the same names as attribute, in `style` and in `<style>`. */
const PROPERTIES = new Set([
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-dashoffset",
  "opacity",
  "color",
  "clip-path",
  "clip-rule",
  "mask",
  "stop-color",
  "stop-opacity",
  "display",
  "visibility",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "letter-spacing",
  "text-anchor",
  "dominant-baseline",
  "paint-order",
  "vector-effect",
  "mix-blend-mode",
  "isolation",
]);

const ATTRIBUTES = new Set([
  "id",
  "class",
  "viewBox",
  "preserveAspectRatio",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "fx",
  "fy",
  "dx",
  "dy",
  "d",
  "points",
  "pathLength",
  "transform",
  "offset",
  "gradientUnits",
  "gradientTransform",
  "spreadMethod",
  "clipPathUnits",
  "maskUnits",
  "maskContentUnits",
  "patternUnits",
  "patternContentUnits",
  "patternTransform",
]);

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** Null if it names something the file made up itself. */
function decode(text: string): string | null {
  let isKnown = true;
  const decoded = text.replace(
    /&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));?/gi,
    (whole, hex?: string, number?: string, name?: string) => {
      const code = hex ? parseInt(hex, 16) : number ? Number(number) : null;
      if (code !== null) {
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }
      if (name && ENTITIES[name]) return ENTITIES[name];
      isKnown = false;
      return whole;
    }
  );
  return isKnown ? decoded : null;
}

const encode = (text: string): string =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Only what a drawing says: no address except a part of the same picture. */
function isPlainValue(value: string): boolean {
  if (/[\\<>{};@]|\/\*/.test(value)) return false;
  const withoutOwn = value.replace(/url\(\s*(["']?)#[\w.:-]+\1\s*\)/gi, "");
  return !/url|expression|javascript|data:|:\/\//i.test(withoutOwn);
}

function cleanDeclarations(style: string): string {
  return style
    .split(";")
    .map((part) => {
      const colon = part.indexOf(":");
      if (colon < 0) return "";
      const name = part.slice(0, colon).trim().toLowerCase();
      const value = part
        .slice(colon + 1)
        .replace(/!\s*important/i, "")
        .trim();
      return PROPERTIES.has(name) && value && isPlainValue(value)
        ? `${name}:${value}`
        : "";
    })
    .filter(Boolean)
    .join(";");
}

/** `<style>`: plain rules for classes, ids and elements; no `@…`. */
function cleanRules(css: string): string {
  const plain = css
    .split("/*")
    .map((part, index) => {
      if (!index) return part;
      const end = part.indexOf("*/");
      return end < 0 ? "" : part.slice(end + 2);
    })
    .join(" ");
  const rules: string[] = [];
  for (const rule of plain.split("}")) {
    const brace = rule.indexOf("{");
    if (brace < 0) continue;
    const selector = rule.slice(0, brace).trim();
    const declarations = cleanDeclarations(rule.slice(brace + 1));
    if (declarations && /^[\w\s.,#-]{1,500}$/.test(selector)) {
      rules.push(`${selector}{${declarations}}`);
    }
  }
  return rules.join("");
}

interface Tag {
  name: string;
  isEnd: boolean;
  isEmpty: boolean;
  attributes: [name: string, value: string][];
}

function readTag(source: string): Tag | null {
  const match = /^<(\/?)([A-Za-z][\w.:-]*)/.exec(source);
  if (!match) return null;
  const inner = source.slice(match[0].length, -1);
  const attributes: Tag["attributes"] = [];
  const pattern = /([^\s=/"']{1,60})\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (
    let found = pattern.exec(inner);
    found && attributes.length < 200;
    found = pattern.exec(inner)
  ) {
    const value = decode(found[2] ?? found[3] ?? "");
    if (value !== null) attributes.push([found[1], value]);
  }
  return {
    name: match[2],
    isEnd: !!match[1],
    isEmpty: /\/\s*$/.test(inner),
    attributes,
  };
}

function cleanAttribute(
  element: string,
  name: string,
  value: string
): string | null {
  if (name === "style") {
    const style = cleanDeclarations(value);
    return style ? ` style="${encode(style)}"` : null;
  }
  // Only to a part of the same picture.
  if (name === "href" || name === "xlink:href") {
    return /^(use|linearGradient|radialGradient|pattern)$/.test(element) &&
      /^#[\w.:-]+$/.test(value.trim())
      ? ` href="${encode(value.trim())}"`
      : null;
  }
  if (!ATTRIBUTES.has(name) && !PROPERTIES.has(name)) return null;
  return isPlainValue(value) ? ` ${name}="${encode(value)}"` : null;
}

/** End of the tag that starts here, quotes respected; -1 if it has none. */
function endOfTag(source: string, start: number): number {
  let quote = "";
  for (let at = start; at < source.length; at++) {
    const char = source[at];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") return at;
  }
  return -1;
}

/** More is no logo, and would only cost time. */
const MAX_ELEMENTS = 5000;
const MAX_DEPTH = 60;

/** The cleaned picture, or null if it cannot be read as one. */
export function cleanSvg(source: string): string | null {
  const out: string[] = [];
  /** Open elements that are kept. */
  const open: string[] = [];
  /** Inside something that is left out: how deep. */
  let skipped = 0;
  let isDrawn = false;
  let count = 0;
  let at = 0;

  const text = (raw: string) => {
    const element = open[open.length - 1];
    if (skipped || !element) return;
    if (element === "style") out.push(encode(cleanRules(decode(raw) ?? "")));
    else if (/^(text|tspan|title|desc)$/.test(element)) {
      out.push(encode(decode(raw) ?? ""));
    }
  };
  const skipTo = (end: string): boolean => {
    const found = source.indexOf(end, at);
    if (found < 0) return false;
    at = found + end.length;
    return true;
  };

  while (at < source.length) {
    const start = source.indexOf("<", at);
    if (start < 0) break;
    if (start > at) text(source.slice(at, start));
    at = start;
    if (source.startsWith("<!--", at)) {
      if (!skipTo("-->")) return null;
      continue;
    }
    if (source.startsWith("<![CDATA[", at)) {
      const from = at + "<![CDATA[".length;
      if (!skipTo("]]>")) return null;
      // As it stands there: nothing in it is a tag.
      text(encode(source.slice(from, at - "]]>".length)));
      continue;
    }
    if (source.startsWith("<?", at)) {
      if (!skipTo("?>")) return null;
      continue;
    }
    if (source.startsWith("<!", at)) {
      // <!DOCTYPE … [ … ]>: names it makes up are not understood.
      const end = source.indexOf(">", at);
      const bracket = source.indexOf("[", at);
      if (end < 0) return null;
      if (bracket > 0 && bracket < end) {
        at = bracket;
        if (!skipTo("]")) return null;
        if (!skipTo(">")) return null;
      } else at = end + 1;
      continue;
    }
    const end = endOfTag(source, at);
    if (end < 0) return null;
    const tag = readTag(source.slice(at, end + 1));
    at = end + 1;
    if (!tag) return null;
    if (tag.isEnd) {
      if (skipped) skipped--;
      else if (open[open.length - 1] === tag.name) {
        out.push(`</${tag.name}>`);
        open.pop();
        // Nothing after the picture counts.
        if (!open.length) break;
      } else return null;
      continue;
    }
    if (++count > MAX_ELEMENTS || open.length > MAX_DEPTH) return null;
    if (skipped || !ELEMENTS.has(tag.name)) {
      if (!open.length) return null;
      if (!tag.isEmpty) skipped++;
      continue;
    }
    if (!open.length && tag.name !== "svg") return null;
    const attributes = tag.attributes
      .map(([name, value]) => cleanAttribute(tag.name, name, value))
      .filter(Boolean)
      .join("");
    const isRoot = !open.length;
    if (DRAWN.test(tag.name)) isDrawn = true;
    out.push(
      `<${tag.name}${isRoot ? ' xmlns="http://www.w3.org/2000/svg"' : ""}${attributes}${tag.isEmpty ? "/>" : ">"}`
    );
    if (!tag.isEmpty) open.push(tag.name);
  }
  return isDrawn && !open.length ? out.join("") : null;
}
