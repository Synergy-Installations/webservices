import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import {
  type AssistantBlock,
  type Block,
  PROCESS_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import type { ProcessInput } from "@com.synergy/frontend-backend-dashboard/processes/process";
import { Plus } from "lucide-react";
import { AskFirst } from "../../calendar/AskFirst";
import { buttonClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";
import { ConditionList } from "./ConditionList";
import { type FormProps, Part } from "./fields";

type BranchBlock = Extract<Block, { kind: "branch" }>;

/** „Je nachdem“: when which way is taken. What happens on it stands below. */
export const BranchForm = ({
  block,
  choices,
  before,
  inputs,
  hasProject,
  onChange,
}: FormProps<BranchBlock> & {
  before: readonly AssistantBlock[];
  inputs: readonly ProcessInput[];
  hasProject: boolean;
}) => {
  const t = useT();
  const { paths } = block;
  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-600">
        {t(
          "Der erste Weg, bei dem alles stimmt, wird genommen. Stimmt keiner, geht es bei „Sonst“ weiter. Was auf einem Weg passiert, fügen Sie in der Ansicht ein."
        )}
      </p>
      {paths.map((path, index) => (
        <Part key={path.id} title={t(`Weg ${index + 1} gilt, wenn`)}>
          <ConditionList
            id={path.id}
            conditions={path.conditions}
            choices={choices}
            before={before}
            inputs={inputs}
            hasProject={hasProject}
            onChange={(conditions) =>
              onChange({
                ...block,
                paths: paths.map((old) =>
                  old === path ? { ...old, conditions } : old
                ),
              })
            }
          />
          {paths.length > 1 && (
            <AskFirst
              className={buttonClasses("flush", "!text-red-700")}
              question={t(
                path.blocks.length
                  ? "Auch die Bausteine auf diesem Weg entfernen?"
                  : "Diesen Weg entfernen?"
              )}
              yes={t("Ja, entfernen")}
              onYes={() =>
                onChange({
                  ...block,
                  paths: paths.filter((old) => old !== path),
                })
              }
            >
              {t("Weg entfernen")}
            </AskFirst>
          )}
        </Part>
      ))}
      {paths.length < PROCESS_LIMITS.paths && (
        <button
          type="button"
          onClick={() =>
            onChange({
              ...block,
              paths: [
                ...paths,
                { id: newKey("way"), conditions: [], blocks: [] },
              ],
            })
          }
          className={buttonClasses("secondary")}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("Weiterer Weg")}
        </button>
      )}
    </div>
  );
};
