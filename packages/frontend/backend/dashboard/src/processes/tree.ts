/**
 * An „Ablauf“ is a list of blocks; some hold further lists: the ways of a
 * branch, what happens when nothing comes, what happens after a „Nein“. So
 * there is no way back, and no run can go round in a circle. Pure.
 */

export interface TreeBlock {
  id: string;
  kind: string;
}

/** A list inside a block. */
export interface InnerList<B> {
  /** „path:<id>“, „else“, „late“ or „no“. */
  key: string;
  blocks: B[];
}

interface Inner<B> {
  paths?: { id: string; blocks: B[] }[];
  otherwise?: B[];
  late?: { blocks: B[] } | null;
  no?: B[];
}

export function listsOf<B extends TreeBlock>(block: B): InnerList<B>[] {
  const { paths, otherwise, late, no } = block as unknown as Inner<B>;
  return [
    ...(paths ?? []).map(({ id, blocks }) => ({ key: `path:${id}`, blocks })),
    ...(otherwise ? [{ key: "else", blocks: otherwise }] : []),
    ...(late ? [{ key: "late", blocks: late.blocks }] : []),
    ...(no ? [{ key: "no", blocks: no }] : []),
  ];
}

/** The same block with other lists in it. */
export function withLists<B extends TreeBlock>(
  block: B,
  change: (blocks: B[], key: string) => B[]
): B {
  const { paths, otherwise, late, no } = block as unknown as Inner<B>;
  return {
    ...block,
    ...(paths
      ? {
          paths: paths.map((path) => ({
            ...path,
            blocks: change(path.blocks, `path:${path.id}`),
          })),
        }
      : {}),
    ...(otherwise ? { otherwise: change(otherwise, "else") } : {}),
    ...(late ? { late: { ...late, blocks: change(late.blocks, "late") } } : {}),
    ...(no ? { no: change(no, "no") } : {}),
  };
}

/** All of them in the order they are read, with how deep they are. */
export const allBlocks = <B extends TreeBlock>(
  blocks: readonly B[],
  depth = 0
): { block: B; depth: number }[] =>
  blocks.flatMap((block) => [
    { block, depth },
    ...listsOf(block).flatMap((list) => allBlocks(list.blocks, depth + 1)),
  ]);

export const findBlock = <B extends TreeBlock>(
  blocks: readonly B[],
  id: string
): B | null =>
  allBlocks(blocks).find(({ block }) => block.id === id)?.block ?? null;

/** The way to a block: every block around it, the outermost first. */
export function aroundBlock<B extends TreeBlock>(
  blocks: readonly B[],
  id: string
): { block: B; key: string }[] | null {
  for (const block of blocks) {
    if (block.id === id) return [];
    for (const { key, blocks: inner } of listsOf(block)) {
      const way = aroundBlock(inner, id);
      if (way) return [{ block, key }, ...way];
    }
  }
  return null;
}

/**
 * Where it goes on after a block: the next one, or the one after the block
 * around it. Null: the end. After a „Nein“ nothing that needed the „Ja“ may
 * follow, so that way always ends.
 */
export function nextAfter<B extends TreeBlock>(
  blocks: readonly B[],
  id: string
): string | null {
  const way = aroundBlock(blocks, id);
  if (!way) return null;
  const inList = (list: readonly B[], of: string): string | null => {
    const index = list.findIndex((block) => block.id === of);
    return list[index + 1]?.id ?? null;
  };
  let current = id;
  for (let depth = way.length; depth >= 0; depth--) {
    const around = way[depth - 1];
    const list = around
      ? (listsOf(around.block).find(({ key }) => key === around.key)?.blocks ??
        [])
      : blocks;
    const next = inList(list, current);
    if (next) return next;
    if (!around || around.key === "no") return null;
    current = around.block.id;
  }
  return null;
}

/** First block of a list in a block, or what comes after the block. */
export const enterList = <B extends TreeBlock>(
  blocks: readonly B[],
  block: B,
  key: string
): string | null => {
  const first = listsOf(block).find((list) => list.key === key)?.blocks[0];
  return first?.id ?? (key === "no" ? null : nextAfter(blocks, block.id));
};

// --- Changing ------------------------------------------------------------

/** Where a list is: "" for the outermost, else „<block>/<list>“. */
export type ListPlace = string;
export const placeOf = (blockId: string, key: string): ListPlace =>
  `${blockId}/${key}`;

function changeList<B extends TreeBlock>(
  blocks: readonly B[],
  place: ListPlace,
  change: (list: B[]) => B[]
): B[] {
  if (!place) return change([...blocks]);
  return blocks.map((block) =>
    withLists(block, (inner, key) =>
      placeOf(block.id, key) === place
        ? change([...inner])
        : changeList(inner, place, change)
    )
  );
}

export const insertBlock = <B extends TreeBlock>(
  blocks: readonly B[],
  place: ListPlace,
  index: number,
  added: B
): B[] =>
  changeList(blocks, place, (list) => [
    ...list.slice(0, index),
    added,
    ...list.slice(index),
  ]);

const everywhere = <B extends TreeBlock>(
  blocks: readonly B[],
  change: (list: B[]) => B[]
): B[] =>
  change([...blocks]).map((block) =>
    withLists(block, (inner) => everywhere(inner, change))
  );

export const replaceBlock = <B extends TreeBlock>(
  blocks: readonly B[],
  next: B
): B[] =>
  everywhere(blocks, (list) =>
    list.map((block) => (block.id === next.id ? next : block))
  );

export const removeBlock = <B extends TreeBlock>(
  blocks: readonly B[],
  id: string
): B[] => everywhere(blocks, (list) => list.filter((block) => block.id !== id));

/** Up or down in its own list. */
export const moveBlock = <B extends TreeBlock>(
  blocks: readonly B[],
  id: string,
  by: -1 | 1
): B[] =>
  everywhere(blocks, (list) => {
    const from = list.findIndex((block) => block.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= list.length) return list;
    const next = [...list];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
  });
