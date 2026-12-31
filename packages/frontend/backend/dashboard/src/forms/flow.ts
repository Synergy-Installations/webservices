/**
 * The way through a questionnaire: which pages somebody sees with these
 * answers, and which questions on them. The browser asks for the next page,
 * the server which answers count. Pure.
 */
import { conditionApplies, type PlainAnswers } from "./conditions";
import {
  type FormPage,
  type FormQuestion,
  PAGE_END,
  type QuestionnaireDefinition,
} from "./definition";

type Pages = Pick<QuestionnaireDefinition, "pages">;

export interface ShownPage {
  page: FormPage;
  questions: FormQuestion[];
}

const isEmptyPage = (page: FormPage): boolean =>
  !page.questions.length && !page.title.trim() && !page.text.trim();

/**
 * All pages from the first to the end. An answer only counts if its question
 * was shown: whoever goes back and takes another way leaves the old answers
 * behind. A page whose questions are all hidden is passed over.
 */
export function shownPages(
  { pages }: Pages,
  answers: PlainAnswers
): ShownPage[] {
  const known: Record<string, PlainAnswers[string]> = {};
  const shown: ShownPage[] = [];
  const visited = new Set<string>();
  let index = 0;
  while (index < pages.length) {
    const page = pages[index];
    // Back to where somebody was already: the check before publishing does
    // not let it through, here it only must not go on for ever.
    if (visited.has(page.key)) break;
    visited.add(page.key);
    const questions = page.questions.filter((question) => {
      const isShown = conditionApplies(question.showIf, known);
      if (isShown) known[question.key] = answers[question.key] ?? null;
      return isShown;
    });
    if (questions.length || (!page.questions.length && !isEmptyPage(page))) {
      shown.push({ page, questions });
    }
    const jump = page.jumps.find((entry) => conditionApplies(entry.if, known));
    if (jump?.to === PAGE_END) break;
    const target = jump
      ? pages.findIndex((entry) => entry.key === jump.to)
      : index + 1;
    index = target === -1 ? index + 1 : target;
  }
  return shown;
}

/**
 * Where a page can lead to. A jump without a condition ends the list: what
 * stands behind it never counts.
 */
export function waysFrom(pages: readonly FormPage[], index: number): string[] {
  const ways: string[] = [];
  for (const { if: condition, to } of pages[index].jumps) {
    ways.push(
      to === PAGE_END || pages.some((page) => page.key === to)
        ? to
        : followingPage(pages, index)
    );
    if (!condition) return Array.from(new Set(ways));
  }
  return Array.from(new Set([...ways, followingPage(pages, index)]));
}

const followingPage = (pages: readonly FormPage[], index: number): string =>
  pages[index + 1]?.key ?? PAGE_END;

/** Every page somebody can get to, without going through `except`. */
export function reachablePages(
  pages: readonly FormPage[],
  except: ReadonlySet<string> = new Set()
): Set<string> {
  const reached = new Set<string>();
  const next = pages.length ? [pages[0].key] : [PAGE_END];
  while (next.length) {
    const key = next.pop()!;
    if (reached.has(key) || except.has(key)) continue;
    reached.add(key);
    if (key !== PAGE_END) {
      next.push(
        ...waysFrom(
          pages,
          pages.findIndex((page) => page.key === key)
        )
      );
    }
  }
  return reached;
}

/** Pages that lead back to themselves, in the order of the list. */
export function pagesInCircles(pages: readonly FormPage[]): string[] {
  const reachable = reachablePages(pages);
  return pages
    .filter(({ key }, index) => {
      if (!reachable.has(key)) return false;
      const seen = new Set<string>();
      const next = waysFrom(pages, index);
      while (next.length) {
        const to = next.pop()!;
        if (to === key) return true;
        if (to === PAGE_END || seen.has(to)) continue;
        seen.add(to);
        next.push(
          ...waysFrom(
            pages,
            pages.findIndex((page) => page.key === to)
          )
        );
      }
      return false;
    })
    .map(({ key }) => key);
}

/** Can nobody get to the end without one of these pages? */
export const nobodyPasses = (
  pages: readonly FormPage[],
  keys: ReadonlySet<string>
): boolean => !reachablePages(pages, keys).has(PAGE_END);
