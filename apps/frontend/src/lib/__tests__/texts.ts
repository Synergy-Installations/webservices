/**
 * Reads the texts out of the code, for the test of the two languages
 * (language.test.ts): which sentences can stand on the screen, and whether
 * each of them goes through `t`.
 */
import ts from "typescript";

/** What `t` cannot know before: the value in a sentence. */
export const HOLE = "{}";

const MANY = 64;

const literalOf = (node: ts.Node): string | null =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
    ? node.text
    : null;

type Choices = ReadonlyMap<string, boolean>;
interface Variant {
  text: string;
  choices: Choices;
}

const both = (a: Variant, b: Variant): Variant | null => {
  for (const [question, answer] of Array.from(b.choices)) {
    if (a.choices.has(question) && a.choices.get(question) !== answer) {
      return null;
    }
  }
  return {
    text: a.text + b.text,
    choices: new Map([...Array.from(a.choices), ...Array.from(b.choices)]),
  };
};

const chosen = (
  question: ts.Expression,
  answer: boolean,
  variants: Variant[]
): Variant[] =>
  variants.flatMap(
    (variant) =>
      both(
        { text: "", choices: new Map([[question.getText(), answer]]) },
        variant
      ) ?? []
  );

function variants(node: ts.Expression): Variant[] {
  const literal = literalOf(node);
  if (literal !== null) return [{ text: literal, choices: new Map() }];
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return variants(node.expression);
  }
  if (ts.isTemplateExpression(node)) {
    let found: Variant[] = [{ text: node.head.text, choices: new Map() }];
    for (const span of node.templateSpans) {
      const inside = variants(span.expression);
      found = found
        .flatMap((before) =>
          inside.flatMap((variant) => both(before, variant) ?? [])
        )
        .map(({ text, choices }) => ({
          text: text + span.literal.text,
          choices,
        }));
      if (found.length > MANY) return [{ text: HOLE, choices: new Map() }];
    }
    return found;
  }
  if (ts.isConditionalExpression(node)) {
    return [
      ...chosen(node.condition, true, variants(node.whenTrue)),
      ...chosen(node.condition, false, variants(node.whenFalse)),
    ];
  }
  if (ts.isBinaryExpression(node)) {
    const { left, right, operatorToken } = node;
    switch (operatorToken.kind) {
      case ts.SyntaxKind.QuestionQuestionToken:
      case ts.SyntaxKind.BarBarToken:
        return [...variants(left), ...variants(right)];
      case ts.SyntaxKind.PlusToken:
        return variants(left).flatMap((a) =>
          variants(right).flatMap((b) => both(a, b) ?? [])
        );
      default:
    }
  }
  return [{ text: HOLE, choices: new Map() }];
}

/** Spaces as on a page; values side by side are one value. */
export const tidy = (text: string): string =>
  text.replace(/(?:\{\})+/g, HOLE).trim();

/**
 * Every sentence an expression can become: `` `${n} Tag${n === 1 ? "" : "e"}` ``
 * gives „{} Tag“ and „{} Tage“. Without a word of its own: nothing.
 */
export const sentencesOf = (node: ts.Expression): string[] =>
  Array.from(new Set(variants(node).map(({ text }) => tidy(text)))).filter(
    hasWords
  );

/** At least two letters that are not a value. */
export const hasWords = (text: string): boolean =>
  /[A-Za-zÄÖÜäöüß]{2}/.test(text.split(HOLE).join(" "));

const SMALL_WORDS =
  /(^|[^\wäöüß])(der|die|das|dem|den|des|ist|und|nicht|Sie|Ihre?[nmrs]?|ein|eine[mnrs]?|wird|werden|für|mit|von|vom|zu|zum|zur|noch|kein|keine[mnrs]?|auf|an|am|im|in|bei|nur|oder|bitte|gibt|hat|haben|sind|seit|bis|aus|alle[nmrs]?|als|wie|was|wer|wenn|schon|mehr|nach|vor|ohne|um|wir|man|es|sich|dass|kann|soll|muss|darf|wurde|neu|neue[mnrs]?|je|pro|über|unter|ab|jede[mnrs]?|diese[mnrs]?|beim|ins|durch|gegen|hier|dort|nichts|etwas|weniger|heute|gestern|morgen|dann|ob|sondern|oben|unten|wieder|dabei|jetzt|gerade|sofort|gleich)(?![\wäöüß])/i;

const HEADERS =
  /^(Content|Cache|Accept|User|Retry|Last|X|Set|If|Idempotency|Stripe)-/;

/**
 * Whether a text outside of `t` is one for people. It is a guess: German
 * signs, small German words, or one single word with a capital letter.
 */
export function isGerman(raw: string): boolean {
  const text = raw.split(HOLE).join(" ").trim().replace(/^\d+ /, "");
  if (
    !hasWords(text) ||
    /^https?:|^[\w.+-]+@[\w.-]+$|^\/|^#|^[.\w-]+\/[\w./*-]*$/.test(text)
  )
    return false;
  if (/[äöüÄÖÜß„“]/.test(text)) return true;
  if (/^[A-Z][a-z]+[.:!?…]?$/.test(text)) return true;
  // „UID-Nummer“, „E-Mail“
  if (/^[A-Z][A-Za-z]*-[A-Z][a-z]+$/.test(text)) return !HEADERS.test(text);
  if (!/\s/.test(text)) return false;
  return (
    SMALL_WORDS.test(text) ||
    // „weitere Person“: a noun in the middle.
    /(^|\s)[a-z]+ [A-Z][a-z]{2,}(?![\w/])/.test(text) ||
    /^[A-Z][a-z]+( [A-Za-z][a-z]+)*[.:!?…]?$/.test(text)
  );
}

/** The parts of a text that stay a value, to look into them on their own. */
function valuesIn(node: ts.Expression): ts.Expression[] {
  if (literalOf(node) !== null) return [];
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return valuesIn(node.expression);
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.flatMap(({ expression }) => valuesIn(expression));
  }
  if (ts.isConditionalExpression(node)) {
    return [
      node.condition,
      ...valuesIn(node.whenTrue),
      ...valuesIn(node.whenFalse),
    ];
  }
  if (
    ts.isBinaryExpression(node) &&
    [
      ts.SyntaxKind.QuestionQuestionToken,
      ts.SyntaxKind.BarBarToken,
      ts.SyntaxKind.PlusToken,
    ].includes(node.operatorToken.kind)
  ) {
    return [...valuesIn(node.left), ...valuesIn(node.right)];
  }
  return [node];
}

export interface FoundText {
  /** As in the catalogue: values are `{}`, a hint stands behind `#`. */
  text: string;
  line: number;
  /**
   * The function or list of the file it stands in and the name it has there,
   * e.g. `DEFINITIONS.body`.
   */
  within: string;
  /** "t": goes through `t`. "page": stands on the page without it. */
  kind: "t" | "text" | "page";
}

/** `t("…")`, and `say("…")` on the server. */
const isTranslated = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  ["t", "say"].includes(node.expression.text);

const COMPARING = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

/** Not for people: names in the code, errors for the log, comparisons. */
const isForCode = (node: ts.Node): boolean =>
  ts.isImportDeclaration(node) ||
  ts.isExportDeclaration(node) ||
  ts.isTypeNode(node) ||
  (ts.isCaseClause(node.parent) && node.parent.expression === node) ||
  (ts.isPropertyAssignment(node.parent) && node.parent.name === node) ||
  (ts.isElementAccessExpression(node.parent) &&
    node.parent.argumentExpression === node) ||
  (ts.isBinaryExpression(node.parent) &&
    COMPARING.has(node.parent.operatorToken.kind)) ||
  // Those with a name of their own are for people: `OfferError`.
  (ts.isNewExpression(node) &&
    /^(Range|Type)?Error$/.test(node.expression.getText())) ||
  (ts.isCallExpression(node) && /^console\./.test(node.expression.getText())) ||
  (ts.isJsxAttribute(node) && /class/i.test(node.name.getText()));

const nameOf = (statement: ts.Statement): string => {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations[0]?.name.getText() ?? "";
  }
  return ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)
    ? (statement.name?.text ?? "")
    : "";
};

/** Between tags or in the property of a tag: nothing translates it later. */
const isOnPage = (node: ts.Node): boolean => {
  for (let at = node.parent; at; at = at.parent) {
    if (isTranslated(at)) return false;
    if (ts.isJsxAttribute(at) || ts.isJsxExpression(at)) return true;
    if (ts.isFunctionLike(at) || ts.isStatement(at)) return false;
  }
  return false;
};

/** The closest name in an object: `{ body: "…" }`. */
const propertyOf = (node: ts.Node): string => {
  for (let at = node.parent; at; at = at.parent) {
    if (ts.isPropertyAssignment(at)) {
      return at.name.getText().replace(/["']/g, "");
    }
    if (ts.isFunctionLike(at) || ts.isStatement(at)) return "";
  }
  return "";
};

/**
 * For the tools of the assistant, whose texts are nearly all for Claude: what
 * people read there goes through `say`, or is the `status` of a tool. Finds
 * where these texts stand: `say(LABELS[art])` leads to the list `LABELS`,
 * `say(found.what)` to every `what: …` of the file.
 */
function saidIn(source: ts.SourceFile): (node: ts.Node) => boolean {
  const values = new Map<string, ts.Expression[]>();
  const properties = new Map<string, ts.Expression[]>();
  const put = (into: typeof values, name: string, value: ts.Expression) =>
    into.set(name, [...(into.get(name) ?? []), value]);
  const calls: ts.CallExpression[] = [];
  const look = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const { initializer, name } = node;
      (name.getText().match(/\w+/g) ?? []).forEach((word) =>
        put(values, word, initializer)
      );
    }
    if (ts.isPropertyAssignment(node)) {
      put(properties, node.name.getText(), node.initializer);
    }
    if (isTranslated(node)) calls.push(node);
    ts.forEachChild(node, look);
  };
  look(source);

  const said = new Set<ts.Node>();
  const seen = new Set<ts.Node>();
  const mark = (value: ts.Expression): void => {
    if (seen.has(value)) return;
    seen.add(value);
    const isList =
      ts.isObjectLiteralExpression(value) || ts.isArrayLiteralExpression(value);
    if (isList || sentencesOf(value).length) said.add(value);
    if (!isList) follow(value);
  };
  /** From what is said to where its words stand. */
  const follow = (text: ts.Expression): void =>
    valuesIn(text).forEach((value) => {
      if (ts.isElementAccessExpression(value)) mark(value.expression);
      else if (ts.isIdentifier(value)) values.get(value.text)?.forEach(mark);
      else if (ts.isPropertyAccessExpression(value)) {
        properties.get(value.name.text)?.forEach(mark);
      } else if (
        ts.isObjectLiteralExpression(value) ||
        ts.isArrayLiteralExpression(value)
      ) {
        said.add(value);
      }
    });
  properties.get("status")?.forEach(mark);
  calls.forEach(({ arguments: [text] }) => text && follow(text));
  return (node) => {
    for (let at: ts.Node | undefined = node; at; at = at.parent) {
      if (said.has(at)) return true;
    }
    return false;
  };
}

/** Every text for people in a file, in the order of the code. */
export function textsIn(
  path: string,
  code: string,
  /** Whether a text without `t` is one for people. */
  isText: (text: string) => boolean = isGerman,
  /** Only what goes through `say`, see `saidIn`. */
  isForClaude = false
): FoundText[] {
  const source = ts.createSourceFile(
    path,
    code,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const isSaid = isForClaude ? saidIn(source) : () => true;
  const found: FoundText[] = [];
  const lineOf = (node: ts.Node) =>
    source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  let statementName = "";
  const add = (text: string, node: ts.Node, kind: FoundText["kind"]) =>
    found.push({
      text,
      line: lineOf(node),
      within: [statementName, propertyOf(node)].filter(Boolean).join("."),
      kind,
    });
  const visit = (node: ts.Node): void => {
    if (isTranslated(node)) {
      const [text, hint, ...rest] = node.arguments;
      if (!text) return;
      const mark =
        hint && ts.isStringLiteral(hint) && hint.text ? `#${hint.text}` : "";
      for (const sentence of sentencesOf(text)) {
        add(sentence + mark, node, "t");
      }
      [...valuesIn(text), ...rest].forEach(visit);
      return;
    }
    if (node.parent && isForCode(node)) return;
    if (ts.isJsxText(node)) {
      const text = node.text.replace(/\s+/g, " ").trim();
      if (hasWords(text)) add(text, node, "page");
      return;
    }
    if (literalOf(node) !== null || ts.isTemplateExpression(node)) {
      for (const text of sentencesOf(node as ts.Expression)) {
        if (isText(text) && isSaid(node))
          add(text, node, isOnPage(node) ? "page" : "text");
      }
      valuesIn(node as ts.Expression).forEach(visit);
      return;
    }
    ts.forEachChild(node, visit);
  };
  for (const statement of source.statements) {
    statementName = nameOf(statement);
    visit(statement);
  }
  return found;
}
