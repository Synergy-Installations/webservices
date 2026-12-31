"use client";

import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { ArrowDown, ArrowUp, MoreHorizontal, Trash2 } from "lucide-react";
import { buttonClasses } from "../shared/page/classes";
import type { MoveStep, SetCurrentStep } from "./useStepsPage";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface StepMenuProps {
  stepId: string;
  title: string;
  isCurrent: boolean;
  /**
   * For who may change the status of the Anfrage (admins, "Anfrage-Status
   * ändern"): make it the current step, or take that mark away.
   */
  change?: SetCurrentStep | null;
  /** For who may change the order of the steps. */
  move?: MoveStep | null;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  /**
   * For who may delete the step (the project's admin, "Rechte zuteilen" on
   * the step). Asks before it deletes.
   */
  onDelete?: (() => void) | null;
  isDeleting?: boolean;
}

const itemClasses =
  "flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm";

/**
 * „Mehr“ of a step: the current step (the status of the Anfrage), its place
 * and deleting. Shows nothing when the user may do none of it.
 */
export const StepMenu = ({
  stepId,
  title,
  isCurrent,
  change,
  move,
  canMoveUp = false,
  canMoveDown = false,
  onDelete,
  isDeleting = false,
}: StepMenuProps) => {
  const t = useT();
  const places = move
    ? (
        [
          ["up", t("Nach oben"), ArrowUp, canMoveUp],
          ["down", t("Nach unten"), ArrowDown, canMoveDown],
        ] as const
      ).filter(([, , , isPossible]) => isPossible)
    : [];
  if (!change && !onDelete && !places.length) return null;
  return (
    <Menu>
      <MenuButton
        disabled={!!change?.isSaving || !!move?.isSaving || isDeleting}
        // Above the link that makes the whole row clickable.
        className={buttonClasses(
          "quiet",
          "relative z-10 shrink-0 max-sm:px-2.5"
        )}
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
        <span className="max-sm:sr-only">{t("Mehr")}</span>
        <span className="sr-only"> {t(`zu „${title}“`)}</span>
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        className="z-50 mt-1 w-64 rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
      >
        {change && (
          <MenuItem>
            <button
              type="button"
              onClick={() => change.setCurrent(isCurrent ? null : stepId)}
              className={`${itemClasses} text-gray-800 data-[focus]:bg-gray-100`}
            >
              {t(
                isCurrent
                  ? "Markierung „Läuft gerade“ entfernen"
                  : "Als aktuellen Schritt setzen"
              )}
            </button>
          </MenuItem>
        )}
        {places.map(([direction, label, Icon]) => (
          <MenuItem key={direction}>
            <button
              type="button"
              onClick={() => move?.move(stepId, direction)}
              className={`${itemClasses} text-gray-800 data-[focus]:bg-gray-100`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t(label)}
            </button>
          </MenuItem>
        ))}
        {onDelete && (
          <MenuItem>
            <button
              type="button"
              onClick={onDelete}
              className={`${itemClasses} text-red-700 data-[focus]:bg-red-50`}
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("Schritt löschen")}
            </button>
          </MenuItem>
        )}
      </MenuItems>
    </Menu>
  );
};

export default StepMenu;
