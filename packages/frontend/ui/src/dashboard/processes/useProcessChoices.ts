import type { ProcessNames } from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import type { Process } from "@com.synergy/frontend-backend-dashboard/processes/process";
import { useMemo } from "react";
import { type RuleChoices, useRuleNames } from "../builder/rules/useRuleNames";

export interface ProcessChoices extends Omit<RuleChoices, "names"> {
  /** All of the company, for „Einen anderen Ablauf starten“. */
  processes: { id: string; name: string }[];
  names: ProcessNames;
}

/** What one can choose from in a block, and the names for its sentence. */
export function useProcessChoices(
  processes: readonly Process[],
  /** The one on the page: what comes from outside has a name there. */
  current: Process | null
): ProcessChoices {
  const { names, ...choices } = useRuleNames();
  return useMemo(
    () => ({
      ...choices,
      processes: processes.map(({ id, name }) => ({ id, name })),
      names: {
        ...names,
        process: (id) => processes.find((process) => process.id === id)?.name,
        input: (key) =>
          current?.inputs.find((input) => input.key === key)?.name,
      },
    }),
    // `choices` is new with each answer, its parts are not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      choices.people,
      choices.fields,
      choices.templates,
      choices.services,
      names,
      processes,
      current?.inputs,
    ]
  );
}
