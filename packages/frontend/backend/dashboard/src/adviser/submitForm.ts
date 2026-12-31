/**
 * How a result of the Berater is kept in an Anfrage: like every configurator
 * in one form of the questionnaire (submits/submitSources.ts), here in a
 * question of its own that the Funnel on the website does not have. Pure.
 */
import type { AdviserRequest } from "./result";
import { type AdviserProduct, ADVISER_PRODUCTS } from "./topics";

/** Kind of the form; the questionnaire itself has nothing to show for it. */
export const ADVISER_FORM_TYPE = "adviser-result";
/** Key under which the result is kept in `form.selected`. */
export const ADVISER_SELECTED_KEY = "adviserRequest";
/** Key of the question in the answers of the Anfrage. */
const ADVISER_QUESTION = "adviser";

export const adviserFormUid = (product: AdviserProduct): string =>
  `adviser-${product}`;

/** Adds the checked result to the answers; changes `data` in place. */
export function attachAdviserRequest(
  data: Record<string, unknown>,
  request: AdviserRequest
): void {
  data[ADVISER_QUESTION] = {
    uid: ADVISER_QUESTION,
    title: "Energieberater",
    form: {
      result: {
        uid: adviserFormUid(request.product),
        type: ADVISER_FORM_TYPE,
        title: "Energieberater",
        defaultVisible: true,
        selected: { [ADVISER_SELECTED_KEY]: request },
      },
    },
  };
}

/**
 * Which product an Anfrage is about, if it came from the Berater. Reads only
 * the name of the form, so it also works while the answers are being edited.
 */
export function adviserProductOf(data: unknown): AdviserProduct | null {
  const read = (value: unknown, key: string): unknown =>
    value instanceof Map
      ? value.get(key)
      : (value as Record<string, unknown> | null | undefined)?.[key];
  const form = read(read(read(data, ADVISER_QUESTION), "form"), "result");
  const uid = read(form, "uid");
  return (
    ADVISER_PRODUCTS.find((product) => adviserFormUid(product) === uid) ?? null
  );
}

/** The answers without the result, for the form to edit them. */
export function withoutAdviserQuestion<T>(data: T): T {
  if (!data || typeof data !== "object" || !(ADVISER_QUESTION in data)) {
    return data;
  }
  const { [ADVISER_QUESTION]: _result, ...rest } = data as Record<
    string,
    unknown
  >;
  return rest as T;
}
