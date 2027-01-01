/**
 * An „Ablauf“ on its way to Claude and back. Claude gets no address of
 * another program, because there may be a key in it, and it can never say
 * that somebody has agreed to what reaches customers. Pure.
 */
import { isObject } from "../platform/inputs";
import { type Block, isBlockId, reachesCustomers, readBlocks } from "./blocks";
import { asRead, newProcess, type Process } from "./process";
import { allBlocks, findBlock, withLists } from "./tree";

/** „https://programm.at/…“ */
function hiddenAddress(url: string): string {
  try {
    return `https://${new URL(url).host}/…`;
  } catch {
    return "";
  }
}

const withAddress = (block: Block, url: string): Block =>
  block.kind === "action" && block.action.kind === "webhook"
    ? { ...block, action: { ...block.action, url } }
    : block;
const addressOf = (block: Block | null): string =>
  block?.kind === "action" && block.action.kind === "webhook"
    ? block.action.url
    : "";

/** Every block changed, also those inside others. */
const eachBlock = (
  blocks: readonly Block[],
  change: (block: Block) => Block
): Block[] =>
  blocks.map((block) =>
    withLists(change(block), (inner) => eachBlock(inner, change))
  );

/** What Claude reads, and sends back changed. */
export const forAssistant = ({
  id,
  name,
  note,
  isOn,
  isDraft,
  trigger,
  conditions,
  inputs,
  blocks,
}: Process) => ({
  id,
  name,
  note,
  isOn,
  isDraft,
  trigger,
  conditions,
  inputs,
  blocks: eachBlock(blocks, (block) =>
    withAddress(block, hiddenAddress(addressOf(block)))
  ),
});

/** The ids in there, wherever they stand. */
function idsIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((entry) => idsIn(entry, found));
  else if (isObject(value)) {
    if (isBlockId(value.id)) found.add(value.id);
    Object.values(value).forEach((entry) => idsIn(entry, found));
  }
  return found;
}

/**
 * Claude need not number its blocks; those it refers to have an id, and no
 * other block may get that one.
 */
function withIds(
  value: unknown,
  chosen: ReadonlySet<string>,
  taken = new Set<string>()
): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((entry) => {
    if (!isObject(entry)) return entry;
    let { id } = entry;
    if (!isBlockId(id) || taken.has(id)) {
      let n = 1;
      while (chosen.has(`b${n}`) || taken.has(`b${n}`)) n++;
      id = `b${n}`;
    }
    taken.add(id as string);
    const inner = (blocks: unknown) => withIds(blocks, chosen, taken);
    const { paths, otherwise, late, no } = entry;
    return {
      ...entry,
      id,
      ...(Array.isArray(paths)
        ? {
            paths: paths.map((path) =>
              isObject(path) ? { ...path, blocks: inner(path.blocks) } : path
            ),
          }
        : {}),
      ...(otherwise ? { otherwise: inner(otherwise) } : {}),
      ...(isObject(late)
        ? { late: { ...late, blocks: inner(late.blocks) } }
        : {}),
      ...(no ? { no: inner(no) } : {}),
    };
  });
}

const withConfirmed = (block: Block, confirmed: boolean): Block =>
  block.kind === "assistant"
    ? { ...block, confirmed }
    : block.kind === "action" && "confirmed" in block.action
      ? { ...block, action: { ...block.action, confirmed } }
      : block;
const isConfirmed = (block: Block): boolean =>
  block.kind === "assistant"
    ? block.confirmed
    : block.kind === "action" &&
      "confirmed" in block.action &&
      block.action.confirmed;
const sameBlock = (a: Block, b: Block): boolean =>
  JSON.stringify(withConfirmed(a, false)) ===
  JSON.stringify(withConfirmed(b, false));

/**
 * What Claude wants to have, as one of ours. A new one is a draft and off,
 * whatever Claude says. `lost`: so many blocks are none.
 */
export function processFromAssistant(
  content: Record<string, unknown>,
  old: Process | null,
  id: string
): { process: Process; lost: number } {
  const { name, note, isOn, trigger, conditions, inputs, blocks } = content;
  const wanted = Object.fromEntries(
    Object.entries({ name, note, trigger, conditions, inputs }).filter(
      ([, value]) => value !== undefined
    )
  );
  const start = old ?? { ...newProcess(id), isDraft: true };
  const read =
    blocks === undefined ? null : readBlocks(withIds(blocks, idsIn(blocks)));
  const process = asRead({
    ...start,
    ...wanted,
    isOn: !!old && (typeof isOn === "boolean" ? isOn : old.isOn),
  } as Process);
  return {
    lost: read?.lost ?? 0,
    process: {
      ...process,
      blocks: eachBlock(read?.blocks ?? start.blocks, (block) => {
        const before = old && findBlock(old.blocks, block.id);
        const address = addressOf(block);
        const known = addressOf(before);
        const restored =
          address && known && address === hiddenAddress(known)
            ? withAddress(block, known)
            : block;
        return withConfirmed(
          restored,
          !!before && isConfirmed(before) && sameBlock(before, restored)
        );
      }),
    },
  };
}

/**
 * What is switched on and reaches customers needs a clear yes: the click on
 * the card is it. `isAsked`: the card has to ask for it.
 */
export function confirmedByCard(process: Process): {
  process: Process;
  isAsked: boolean;
} {
  const open = allBlocks(process.blocks).filter(
    ({ block }) => reachesCustomers(block) && !isConfirmed(block)
  );
  if (!process.isOn || !open.length) return { process, isAsked: false };
  return {
    isAsked: true,
    process: {
      ...process,
      blocks: eachBlock(process.blocks, (block) =>
        reachesCustomers(block) ? withConfirmed(block, true) : block
      ),
    },
  };
}
