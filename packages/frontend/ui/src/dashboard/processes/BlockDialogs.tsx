import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import {
  type Block,
  BLOCK_HELP,
  BLOCK_KINDS,
  type BlockKind,
  INPUT_PREFIX,
  newBlock,
  RESULT_PLACEHOLDER,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import {
  assistantsBefore,
  hasProject,
  type Process,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import { blockNeeds } from "@com.synergy/frontend-backend-dashboard/processes/needs";
import {
  aroundBlock,
  listsOf,
  moveBlock,
  removeBlock,
  replaceBlock,
} from "@com.synergy/frontend-backend-dashboard/processes/tree";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { ArrowDown, ArrowUp } from "lucide-react";
import { AskFirst } from "../calendar/AskFirst";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { ModalWindow } from "../shared/page/ModalDialog";
import { useT } from "../shared/language/useT";
import { BlockIcon } from "./blockLook";
import { ActionForm } from "./forms/ActionForm";
import { ApprovalForm } from "./forms/ApprovalForm";
import { AssistantForm } from "./forms/AssistantForm";
import { BranchForm } from "./forms/BranchForm";
import { StartForm } from "./forms/StartForm";
import { WaitForm } from "./forms/WaitForm";
import type { ProcessChoices } from "./useProcessChoices";

const WINDOW =
  "m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-xl rounded-2xl sm:p-5";

/** „+“: which block? */
export const AddBlockDialog = ({
  onAdd,
  onClose,
}: {
  onAdd: (block: Block) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  return (
    <ModalWindow
      title={t("Was kommt als Nächstes?")}
      onClose={onClose}
      className={WINDOW}
    >
      <ul className="space-y-2">
        {(Object.keys(BLOCK_KINDS) as BlockKind[])
          .filter((kind) => blockNeeds(newBlock(kind, "x")).every(isOn))
          .map((kind) => (
            <li key={kind}>
              <button
                type="button"
                onClick={() => onAdd(newBlock(kind, newKey("b")))}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-gray-200 p-2.5 text-left hover:border-gray-400 ${focusRing}`}
              >
                <BlockIcon kind={kind} />
                <span className="min-w-0">
                  <span className="block font-medium text-gray-900">
                    {t(BLOCK_KINDS[kind])}
                  </span>
                  <span className="block text-sm text-gray-600">
                    {t(BLOCK_HELP[kind])}
                  </span>
                </span>
              </button>
            </li>
          ))}
      </ul>
    </ModalWindow>
  );
};

/** The list a block stands in. */
function siblingsOf(process: Process, id: string): readonly Block[] {
  const around = aroundBlock(process.blocks, id)?.at(-1);
  if (!around) return process.blocks;
  return (
    listsOf(around.block).find(({ key }) => key === around.key)?.blocks ?? []
  );
}

/** One block, or what sets the process off, to change. */
export const BlockDialog = ({
  process,
  block,
  choices,
  errors,
  isStored,
  onChange,
  onClose,
}: {
  process: Process;
  /** Null: the start. */
  block: Block | null;
  choices: ProcessChoices;
  errors: Record<string, string>;
  isStored: boolean;
  onChange: (part: Partial<Process>) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const isAboutProject = hasProject(process.trigger);
  const before = block ? assistantsBefore(process.blocks, block.id) : [];
  const placeholders = [
    ...process.inputs.map(
      ({ key, name }) => [`${INPUT_PREFIX}${key}`, name || key] as const
    ),
    ...(before.length
      ? [[RESULT_PLACEHOLDER, t("Ergebnis des Assistenten")] as const]
      : []),
  ];
  const change = (next: Block) =>
    onChange({ blocks: replaceBlock(process.blocks, next) });

  const form = () => {
    switch (block?.kind) {
      case undefined:
        return (
          <StartForm
            process={process}
            choices={choices}
            errors={errors}
            isStored={isStored}
            onChange={onChange}
          />
        );
      case "action":
        return (
          <ActionForm
            block={block}
            choices={choices}
            hasProject={isAboutProject}
            placeholders={placeholders}
            processId={process.id}
            onChange={change}
          />
        );
      case "wait":
        return (
          <WaitForm
            block={block}
            choices={choices}
            hasProject={isAboutProject}
            onChange={change}
          />
        );
      case "branch":
        return (
          <BranchForm
            block={block}
            choices={choices}
            before={before}
            inputs={process.inputs}
            hasProject={isAboutProject}
            onChange={change}
          />
        );
      case "approval":
        return (
          <ApprovalForm
            block={block}
            choices={choices}
            placeholders={placeholders}
            onChange={change}
          />
        );
      case "assistant":
        return <AssistantForm block={block} onChange={change} />;
      case "end":
        return (
          <label className="block text-sm text-gray-900">
            <span className="mb-1 block">
              {t("Was im Protokoll stehen soll (freiwillig)")}
            </span>
            <input
              type="text"
              value={block.note}
              maxLength={300}
              onChange={(event) =>
                change({ ...block, note: event.target.value })
              }
              className="min-h-[44px] w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-base text-gray-900"
            />
          </label>
        );
    }
  };

  const siblings = block ? siblingsOf(process, block.id) : [];
  const index = siblings.findIndex(({ id }) => id === block?.id);
  const isHoldingMore =
    !!block && listsOf(block).some(({ blocks }) => blocks.length > 0);
  const error = block && errors[block.id];
  return (
    <ModalWindow
      title={t(block ? BLOCK_KINDS[block.kind] : "Beginn")}
      onClose={onClose}
      className={WINDOW}
    >
      {form()}
      {error && <p className="mt-4 text-sm text-amber-900">{t(error)}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-gray-200 pt-4">
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("primary")}
        >
          {t("Fertig")}
        </button>
        {block && (
          <>
            {index > 0 && (
              <button
                type="button"
                aria-label={t("Nach oben schieben")}
                onClick={() =>
                  onChange({ blocks: moveBlock(process.blocks, block.id, -1) })
                }
                className={buttonClasses("quiet")}
              >
                <ArrowUp className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            {index < siblings.length - 1 && (
              <button
                type="button"
                aria-label={t("Nach unten schieben")}
                onClick={() =>
                  onChange({ blocks: moveBlock(process.blocks, block.id, 1) })
                }
                className={buttonClasses("quiet")}
              >
                <ArrowDown className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            <AskFirst
              className={buttonClasses("quiet", "!text-red-700")}
              question={t(
                isHoldingMore
                  ? "Auch alles darunter wird entfernt. Entfernen?"
                  : "Diesen Baustein entfernen?"
              )}
              yes={t("Ja, entfernen")}
              onYes={() => {
                onChange({ blocks: removeBlock(process.blocks, block.id) });
                onClose();
              }}
            >
              {t("Entfernen")}
            </AskFirst>
          </>
        )}
      </div>
    </ModalWindow>
  );
};
