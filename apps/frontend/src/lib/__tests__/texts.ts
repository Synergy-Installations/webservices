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
  /(^|[^\wäöüß])(der|die|das|dem|den|des|ist|und|nicht|Sie|Ihre?[nmrs]?|ein|eine[mnrs]?|wird|werden|für|mit|von|vom|zu|zum|zur|noch|kein|keine[mnrs]?|auf|an|am|im|in|bei|nur|oder|bitte|gibt|hat|haben|sind|seit|bis|aus|alle[nmrs]?|als|wie|was|wer|wenn|schon|mehr|nach|vor|ohne|um|wir|man|es|sich|dass|kann|soll|muss|darf|wurde|neu|neue[mnrs]?|je|pro|über)(?![\wäöüß])/i;

/**
 * Whether a text outside of `t` is one for people. It is a guess: German
 * signs, small German words, or one single word with a capital letter.
 */
export function isGerman(raw: string): boolean {
  const text = raw.split(HOLE).join(" ").trim();
  if (
    !hasWords(text) ||
    /^https?:|^[\w.+-]+@[\w.-]+$|^\/|^#|^[.\w-]+\/[\w./*-]*$/.test(text)
  )
    return false;
  if (/[äöüÄÖÜß„“]/.test(text)) return true;
  if (/^[A-Z][a-z]+[.:!?…]?$/.test(text)) return true;
  if (!/\s/.test(text)) return false;
  return (
    SMALL_WORDS.test(text) ||
    /^[A-Z][a-z]+( [A-Za-z][a-z]+)*[.:!?…]?$/.test(text)
  );
}
