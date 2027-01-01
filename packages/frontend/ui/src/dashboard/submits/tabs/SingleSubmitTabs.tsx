"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Loader2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { IsUpdateSubmitLoadingState } from "@com.synergy/frontend-ui/StepsSubmit";
import { useArrangement } from "../../builder/useArrangement";
import { UnreadBadge } from "../../messages/UnreadBadge";
import { useUnread, useUnreadUpdates } from "../../messages/useUnread";
import { buttonClasses } from "../../shared/page/classes";
import { useSubmitPage } from "../detail/useSubmitPage";
import { activeSubmitTab } from "./activeSubmitTab";
import { visibleSubmitTabs } from "./submitTabs";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface SingleSubmitTabsProps {
  params: { id: string };
  SingleStepTabsEdit?: SingleSubmitTabsEdit;
}

interface SingleSubmitTabsEdit {
  saveStepToggle: boolean;
  setSaveStepToggle: (saveStepToggle: boolean) => void;
  editStepToggle: boolean;
  setEditStepToggle: (editStepToggle: boolean) => void;
  isUpdateStepLoading: IsUpdateSubmitLoadingState;
  setIsUpdateStepLoading: React.Dispatch<
    React.SetStateAction<IsUpdateSubmitLoadingState>
  >;
}

/**
 * The parts of an Anfrage, below its header. On a phone the row can be
 * swiped; the active tab is always in view.
 */
export const SingleSubmitTabs = ({
  params: { id },
  SingleStepTabsEdit: edit,
}: SingleSubmitTabsProps) => {
  const t = useT();
  const { tab: activeTab, isExact } = activeSubmitTab(usePathname());
  const { canSeePrices } = useAccess();
  const { isOn } = useFeatures();
  const { isCustomer, isOnTeam } = useSubmitPage(id);
  const { tabs: setup } = useArrangement();
  const tabs = visibleSubmitTabs(
    { canSeePrices, isCustomer, isOnTeam },
    isOn,
    setup
  );
  const listRef = useRef<HTMLUListElement>(null);
  const unread = useUnread();
  useUnreadUpdates();

  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !active) return;
    // Not scrollIntoView: that would also move the page.
    const offset =
      active.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollLeft += offset - (list.clientWidth - active.clientWidth) / 2;
    // The tabs of switched-on functions come a moment later.
  }, [activeTab, tabs.length]);

  const isSaving =
    edit?.isUpdateStepLoading.assets || edit?.isUpdateStepLoading.membersRights;

  return (
    <div className="shrink-0 border-b border-gray-200 bg-white">
      {/* Same width and left edge as the header and the content. */}
      <div className="mx-auto w-full max-w-6xl md:flex md:items-center md:justify-between md:gap-4 md:pr-6">
        <nav aria-label={t("Bereiche der Anfrage")} className="min-w-0">
          <ul
            ref={listRef}
            className="flex overflow-x-auto px-1 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden"
          >
            {tabs.map(({ key, label, path, icon: Icon }) => {
              const isActive = key === activeTab;
              return (
                <li key={key} className="shrink-0">
                  <Link
                    href={`/dashboard/submits/${id}${path}`}
                    data-tour={`tab-${key}`}
                    aria-current={
                      isActive ? (isExact ? "page" : true) : undefined
                    }
                    className={`flex min-h-[48px] items-center gap-2 border-b-[3px] px-3 pt-[3px] text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-700 ${
                      isActive
                        ? "border-synergy-light-blue font-semibold text-cyan-800"
                        : "border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-900"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t(label)}
                    {key === "messages" && (
                      <UnreadBadge count={unread.ofChats(id)} />
                    )}
                    {key === "steps" && (
                      <UnreadBadge count={unread.ofSteps(id)} />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {edit && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-gray-100 px-4 py-2 md:border-0 md:p-0">
            <button
              type="button"
              onClick={() => edit.setEditStepToggle(!edit.editStepToggle)}
              className={buttonClasses("secondary")}
            >
              {t(edit.editStepToggle ? "Abbrechen" : "Bearbeiten")}
            </button>
            {edit.editStepToggle && (
              <button
                type="button"
                onClick={() => edit.setSaveStepToggle(true)}
                className={buttonClasses("primary")}
              >
                {t("Speichern")}
                {isSaving && (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SingleSubmitTabs;
