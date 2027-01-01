"use client";

import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { CircleHelp } from "lucide-react";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  Link,
  usePathname,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { focusRing } from "../../shared/page/classes";
import { useViewer } from "../../shared/viewer";
import { useTour } from "../../tour/context";
import { TOUR_PAGE } from "../../tour/TourNotes";
import { topicFor } from "./topics";
import { useT } from "../../shared/language/useT";

export const HELP_PATH = "/dashboard/hilfe";

const markClasses = `-my-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900 ${focusRing}`;
const itemClasses =
  "flex min-h-[44px] w-full items-center rounded-lg px-3 py-2 text-left text-sm text-gray-800 data-[focus]:bg-gray-100";

/**
 * „?“ next to the heading of a page: the topic of „Hilfe“ about it. Where
 * the „Rundgang“ has a chapter about the page, one can choose between them.
 */
export const HelpLink = () => {
  const t = useT();
  const path = usePathname();
  const { viewer, isLoading } = useViewer();
  const { isOn } = useFeatures();
  const { chapterHere, isRunning, act } = useTour();
  const hasTopics = isOn("helpPages");
  const hasChapter = !!chapterHere && !isRunning;
  if (isLoading || (!hasTopics && !hasChapter) || path.startsWith(HELP_PATH)) {
    return null;
  }
  const topic = topicFor(path, viewer, isOn);
  const label = t(topic ? `Hilfe: ${topic.title}` : "Hilfe");
  const href = topic ? `${HELP_PATH}/${topic.key}` : HELP_PATH;
  const icon = <CircleHelp className="h-5 w-5" aria-hidden="true" />;
  if (!hasChapter) {
    return (
      <Link href={href} title={label} className={markClasses}>
        {icon}
        <span className="sr-only">{label}</span>
      </Link>
    );
  }
  return (
    <Menu>
      <MenuButton title={t("Hilfe")} className={markClasses}>
        {icon}
        <span className="sr-only">{t("Hilfe")}</span>
      </MenuButton>
      <MenuItems
        anchor="bottom start"
        className="z-[60] mt-1 w-64 rounded-xl border border-gray-200 bg-white p-1 font-normal shadow-lg focus:outline-none"
      >
        <MenuItem>
          <button
            type="button"
            onClick={() =>
              void act({ do: "chapter", chapter: chapterHere.key })
            }
            className={itemClasses}
          >
            {t("Zeig mir diese Seite")}
          </button>
        </MenuItem>
        {hasTopics && (
          <MenuItem>
            <Link href={href} className={itemClasses}>
              {label}
            </Link>
          </MenuItem>
        )}
        <MenuItem>
          <Link href={TOUR_PAGE} className={itemClasses}>
            {t("Alle Kapitel im Rundgang")}
          </Link>
        </MenuItem>
      </MenuItems>
    </Menu>
  );
};

export default HelpLink;
