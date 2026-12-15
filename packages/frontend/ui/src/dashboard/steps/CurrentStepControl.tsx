"use client";

import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { MoreHorizontal } from "lucide-react";
import { buttonClasses } from "../shared/page/classes";
import type { SetCurrentStep } from "./useStepsPage";

/* eslint-disable-next-line */
export interface CurrentStepControlProps {
  stepId: string;
  title: string;
  isCurrent: boolean;
  change: SetCurrentStep;
}

/**
 * „Mehr“ of a step, for who may change the status of the Anfrage (admins,
 * "Anfrage-Status ändern"): make it the current step, or take that mark
 * away. The current step is the status of the Anfrage. Show it only to them.
 */
export const CurrentStepControl = ({
  stepId,
  title,
  isCurrent,
  change,
}: CurrentStepControlProps) => (
  <Menu>
    <MenuButton
      disabled={change.isSaving}
      // Above the link that makes the whole row clickable.
      className={buttonClasses("quiet", "relative z-10 shrink-0 max-sm:px-2.5")}
    >
      <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      <span className="max-sm:sr-only">Mehr</span>
      <span className="sr-only"> zu „{title}“</span>
    </MenuButton>
    <MenuItems
      anchor="bottom end"
      className="z-50 mt-1 w-64 rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
    >
      <MenuItem>
        <button
          type="button"
          onClick={() => change.setCurrent(isCurrent ? null : stepId)}
          className="flex min-h-[44px] w-full items-center rounded-lg px-3 py-2 text-left text-sm text-gray-800 data-[focus]:bg-gray-100"
        >
          {isCurrent
            ? "Markierung „Läuft gerade“ entfernen"
            : "Als aktuellen Schritt setzen"}
        </button>
      </MenuItem>
    </MenuItems>
  </Menu>
);

export default CurrentStepControl;
