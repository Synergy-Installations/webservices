/**
 * An „Ablauf“ as a list of rows, drawn from top to bottom: on a card of the
 * assistant, where nothing can be changed. Pure.
 */
import { asWritten, type Translate } from "../language/translate";
import {
  allowedWords,
  type Block,
  blockDetail,
  type BlockKind,
  blockWords,
  listWords,
  type ProcessNames,
} from "./blocks";
import { type Process, startWords } from "./process";
import { listsOf } from "./tree";

export interface DiagramRow {
  /** How far inside. */
  depth: number;
  /** „way“: the name of what stands below it. */
  kind: BlockKind | "start" | "way";
  text: string;
  detail: string;
}

const detailOf = (block: Block, names: ProcessNames, t: Translate): string =>
  block.kind === "assistant"
    ? `${blockDetail(block, t, names)}\n${allowedWords(block, t)}`
    : blockDetail(block, t, names);

const rowsOf = (
  blocks: readonly Block[],
  depth: number,
  names: ProcessNames,
  t: Translate
): DiagramRow[] =>
  blocks.flatMap((block) => [
    {
      depth,
      kind: block.kind,
      text: blockWords(block, names, t),
      detail: detailOf(block, names, t),
    },
    ...listsOf(block)
      // What „Sonst“ or „zu spät“ does not do needs no row.
      .filter(({ blocks: inner }) => inner.length)
      .flatMap(({ key, blocks: inner }) => [
        {
          depth: depth + 1,
          kind: "way" as const,
          text: listWords(block, key, names, t),
          detail: "",
        },
        ...rowsOf(inner, depth + 1, names, t),
      ]),
  ]);

export const diagramOf = (
  process: Process,
  names: ProcessNames = {},
  t: Translate = asWritten
): DiagramRow[] => [
  {
    depth: 0,
    kind: "start",
    text: startWords(process, names, t),
    detail: "",
  },
  ...rowsOf(process.blocks, 0, names, t),
];
