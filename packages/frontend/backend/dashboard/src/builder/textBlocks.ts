/** Parts of a paper that a company wrote itself („Schluss“, „Fußnote“). Pure. */
import type { OwnText } from "../helper/api/email/mailLayout";
import { Html } from "../pdf/html";
import { formatText, type TextValues } from "./textFormat";
import type { TextKey } from "./texts";

/** Only those that are not as in the program. */
export type OwnBlocks = Partial<Record<TextKey, OwnText>>;

/** Null if there is nothing to print: the paper stays as it was. */
export function ownBlock(
  own: OwnText | undefined,
  values: TextValues,
  { small = false }: { small?: boolean } = {}
): Html | null {
  if (!own) return null;
  const parts = formatText(own.body, { ...own.common, ...values });
  if (!parts.length) return null;
  const body = parts
    .map(({ html }) => (html.startsWith("<ul>") ? html : `<p>${html}</p>`))
    .join("");
  return new Html(
    small
      ? `<div class="small" style="margin-top:7mm">${body}</div>`
      : `<div style="margin-top:4mm">${body}</div>`
  );
}
