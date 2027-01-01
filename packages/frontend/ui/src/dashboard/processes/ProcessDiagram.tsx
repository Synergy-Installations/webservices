import {
  allowedWords,
  type Block,
  blockDetail,
  blockWords,
  listWords,
  PROCESS_LIMITS,
  type ProcessNames,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import {
  blockNeeds,
  switchedOff,
  triggerNeeds,
} from "@com.synergy/frontend-backend-dashboard/processes/needs";
import {
  type Process,
  startWords,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import {
  allBlocks,
  listsOf,
  placeOf,
} from "@com.synergy/frontend-backend-dashboard/processes/tree";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Plus, TriangleAlert } from "lucide-react";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { BlockIcon } from "./blockLook";

export interface Place {
  /** See tree.ts. */
  place: string;
  index: number;
}

interface DiagramProps {
  process: Process;
  names: ProcessNames;
  errors: Record<string, string>;
  /** „start“ or the id of a block. */
  onOpen: (id: string) => void;
  onAdd: (place: Place) => void;
}

const Hint = ({ children }: { children: React.ReactNode }) => (
  <span className="mt-1 flex items-start gap-1.5 text-sm text-amber-900">
    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
    <span className="min-w-0 break-words">{children}</span>
  </span>
);

/** One block: the whole card opens it. */
const Card = ({
  kind,
  text,
  detail,
  error,
  needed,
  onOpen,
}: {
  kind: Block["kind"] | "start";
  text: string;
  detail: string;
  error?: string;
  /** Names of functions that are switched off. */
  needed: readonly string[];
  onOpen: () => void;
}) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex min-h-[56px] w-full items-start gap-3 rounded-xl border bg-white p-2.5 text-left shadow-sm hover:border-gray-400 ${focusRing} ${
        error || needed.length ? "border-amber-400" : "border-gray-200"
      }`}
    >
      <BlockIcon kind={kind} />
      <span className="min-w-0 flex-1 py-1">
        <span className="block break-words text-sm font-medium text-gray-900">
          {text}
        </span>
        {detail && (
          <span className="mt-0.5 line-clamp-3 whitespace-pre-line break-words text-sm text-gray-600">
            {detail}
          </span>
        )}
        {error && <Hint>{t(error)}</Hint>}
        {needed.length > 0 && (
          <Hint>
            {t(
              `Dafür muss „${needed.map((name) => t(name)).join(", ")}“ eingeschaltet sein.`
            )}
          </Hint>
        )}
      </span>
    </button>
  );
};

/** The line between two blocks, with „+“ on it. */
const Add = ({
  label,
  isLine = true,
  onAdd,
}: {
  label: string;
  isLine?: boolean;
  onAdd: () => void;
}) => (
  <div className="relative flex h-11 items-center">
    {isLine && (
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-[27px] w-0.5 bg-gray-300"
      />
    )}
    <button
      type="button"
      onClick={onAdd}
      aria-label={label}
      title={label}
      className={`group relative left-[6px] flex h-11 w-11 items-center justify-center rounded-full ${focusRing}`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 group-hover:border-cyan-700 group-hover:text-cyan-800">
        <Plus className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
  </div>
);

const detailOf = (
  block: Block,
  names: ProcessNames,
  t: ReturnType<typeof useT>
): string =>
  block.kind === "assistant"
    ? [blockDetail(block, t, names), allowedWords(block, t)]
        .filter(Boolean)
        .join("\n")
    : blockDetail(block, t, names);

const BlockList = ({
  blocks,
  place,
  depth,
  isFull,
  ...diagram
}: DiagramProps & {
  blocks: readonly Block[];
  place: string;
  depth: number;
  /** So many blocks as there may be. */
  isFull: boolean;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { names, errors, onOpen, onAdd } = diagram;
  const add = (index: number, isLine = true) =>
    !isFull && (
      <Add
        label={t(
          index < blocks.length
            ? "Hier einen Baustein einfügen"
            : "Baustein hinzufügen"
        )}
        isLine={isLine}
        onAdd={() => onAdd({ place, index })}
      />
    );
  return (
    <ol className={isFull ? "space-y-3" : undefined}>
      {blocks.map((block, index) => (
        <li key={block.id}>
          {add(index)}
          <Card
            kind={block.kind}
            text={blockWords(block, names, t)}
            detail={detailOf(block, names, t)}
            error={errors[block.id]}
            needed={switchedOff(blockNeeds(block), isOn)}
            onOpen={() => onOpen(block.id)}
          />
          {depth < PROCESS_LIMITS.depth &&
            listsOf(block).map(({ key, blocks: inner }) => (
              <div
                key={key}
                role="group"
                aria-label={listWords(block, key, names, t)}
                className="ml-3 mt-2 border-l-2 border-gray-300 pl-3"
              >
                <p className="break-words pt-1 text-sm font-medium text-gray-700">
                  {listWords(block, key, names, t)}
                </p>
                {!inner.length && (
                  <p className="text-sm text-gray-500">
                    {t(
                      key === "no"
                        ? "Nichts, der Ablauf ist zu Ende."
                        : "Nichts, es geht gleich weiter."
                    )}
                  </p>
                )}
                <BlockList
                  {...diagram}
                  blocks={inner}
                  place={placeOf(block.id, key)}
                  depth={depth + 1}
                  isFull={isFull}
                />
              </div>
            ))}
        </li>
      ))}
      <li>{add(blocks.length)}</li>
    </ol>
  );
};

/** An „Ablauf“ from top to bottom; each block opens, „+“ puts one in. */
export const ProcessDiagram = (diagram: DiagramProps) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { process, names, errors, onOpen } = diagram;
  const startError =
    errors.trigger ??
    Object.entries(errors).find(([key]) =>
      /^(conditions|inputs)\./.test(key)
    )?.[1];
  return (
    <div className="max-w-2xl">
      <Card
        kind="start"
        text={startWords(process, names, t)}
        detail=""
        error={startError}
        needed={switchedOff(
          [
            ...triggerNeeds(process.trigger),
            ...blockNeeds({
              id: "start",
              kind: "branch",
              paths: [{ id: "w", conditions: process.conditions, blocks: [] }],
              otherwise: [],
            }),
          ],
          isOn
        )}
        onOpen={() => onOpen("start")}
      />
      <BlockList
        {...diagram}
        blocks={process.blocks}
        place=""
        depth={0}
        isFull={allBlocks(process.blocks).length >= PROCESS_LIMITS.blocks}
      />
      {errors.blocks && <Hint>{t(errors.blocks)}</Hint>}
    </div>
  );
};

export default ProcessDiagram;
