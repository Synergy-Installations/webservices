"use client";

import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useGetApplicationsQuery } from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  Link,
  usePathname,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronDown, FolderCog } from "lucide-react";
import { useArrangement } from "../../builder/useArrangement";
import { useViewer } from "../viewer";
import { activeEntry, barMenu, dashboardMenu, MenuEntry } from "./menu";
import { useT } from "../language/useT";

function useMainMenu() {
  const { viewer } = useViewer();
  const { isOn } = useFeatures();
  const { data: pending } = useGetApplicationsQuery(
    { status: "pending" },
    { skip: !viewer.isMontageAdmin }
  );
  const { menu: setup } = useArrangement();
  const menu = dashboardMenu(viewer, isOn, setup);
  return {
    menu,
    active: activeEntry(usePathname(), menu),
    pendingCount: pending?.data?.length ?? 0,
  };
}

/** New applications of Montageteams wait for an answer. */
const Badge = ({ entry, count }: { entry: MenuEntry; count: number }) => {
  const t = useT();
  return entry.key === "teams" && count > 0 ? (
    <span className="ms-2 rounded-full bg-red-500 px-1.5 text-xs text-white">
      {count}
      <span className="sr-only"> {t("offen")}</span>
    </span>
  ) : null;
};

/** Its name for the „Rundgang“ (tour/chapters.ts). */
const tourPlace = ({ key }: MenuEntry) => `menu-${key}`;

const barClasses = (isActive: boolean) =>
  `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700 dark:hover:bg-gray-700 dark:hover:text-white ${
    isActive
      ? "bg-gray-100 text-cyan-800 dark:bg-gray-700"
      : "bg-gray-50 dark:bg-gray-800"
  }`;
const barIconClasses = "me-2 h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400";

/** The row at the top, on wide screens. */
export const MenuBar = () => {
  const t = useT();
  const { menu, active, pendingCount } = useMainMenu();
  const { bar, rest, restLabel } = barMenu(menu);
  const isRestActive = rest.some(({ key }) => key === active);
  return (
    <ul className="flex items-center gap-1 text-sm font-medium xl:gap-2">
      {bar.map((entry) => (
        <li key={entry.key}>
          <Link
            href={entry.href}
            aria-current={entry.key === active ? "page" : undefined}
            data-tour={tourPlace(entry)}
            className={barClasses(entry.key === active)}
          >
            <entry.icon className={barIconClasses} aria-hidden="true" />
            {t(entry.label)}
            <Badge entry={entry} count={pendingCount} />
          </Link>
        </li>
      ))}
      {rest.length > 0 && (
        <li>
          <Menu>
            <MenuButton
              data-tour="menu-more"
              className={barClasses(isRestActive)}
            >
              <FolderCog className={barIconClasses} aria-hidden="true" />
              {t(restLabel)}
              {rest.map((entry) => (
                <Badge key={entry.key} entry={entry} count={pendingCount} />
              ))}
              <ChevronDown className="ms-1 h-4 w-4" aria-hidden="true" />
            </MenuButton>
            <MenuItems
              anchor="bottom end"
              className="z-[60] mt-1 w-60 rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
            >
              {rest.map((entry) => (
                <RestItem
                  key={entry.key}
                  entry={entry}
                  isActive={entry.key === active}
                >
                  <Badge entry={entry} count={pendingCount} />
                </RestItem>
              ))}
            </MenuItems>
          </Menu>
        </li>
      )}
    </ul>
  );
};

const RestItem = ({
  entry,
  isActive,
  children,
}: {
  entry: MenuEntry;
  isActive: boolean;
  children: React.ReactNode;
}) => {
  const t = useT();
  return (
    <MenuItem>
      <Link
        href={entry.href}
        aria-current={isActive ? "page" : undefined}
        data-tour={tourPlace(entry)}
        className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm data-[focus]:bg-gray-100 ${
          isActive ? "font-semibold text-cyan-800" : "text-gray-800"
        }`}
      >
        <entry.icon
          className="h-4 w-4 shrink-0 text-gray-500"
          aria-hidden="true"
        />
        {t(entry.label)}
        {children}
      </Link>
    </MenuItem>
  );
};

/** The same entries below each other, at the side on phones and tablets. */
export const MenuList = ({ onSelect }: { onSelect: () => void }) => {
  const t = useT();
  const { menu, active, pendingCount } = useMainMenu();
  const item = (entry: MenuEntry) => (
    <li key={entry.key}>
      <Link
        href={entry.href}
        onClick={onSelect}
        aria-current={entry.key === active ? "page" : undefined}
        data-tour={tourPlace(entry)}
        className={`group flex min-h-[44px] items-center rounded-lg p-2 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 ${
          entry.key === active ? "bg-gray-100 text-cyan-800" : "text-gray-900"
        }`}
      >
        <entry.icon
          className="h-5 w-5 shrink-0 text-gray-500 transition duration-75 group-hover:text-gray-900 dark:text-gray-400 dark:group-hover:text-white"
          aria-hidden="true"
        />
        <span className="ms-3 min-w-0 flex-1">{t(entry.label)}</span>
        <Badge entry={entry} count={pendingCount} />
      </Link>
    </li>
  );
  return (
    <>
      <ul className="space-y-1 font-medium">{menu.main.map(item)}</ul>
      {menu.office.length > 0 && (
        <>
          <h2 className="mt-4 border-t border-gray-200 px-2 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
            {t("Verwaltung")}
          </h2>
          <ul className="space-y-1 font-medium">{menu.office.map(item)}</ul>
        </>
      )}
    </>
  );
};
