"use client";

import { CircleHelp } from "lucide-react";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  Link,
  usePathname,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { focusRing } from "../../shared/page/classes";
import { useViewer } from "../../shared/viewer";
import { topicFor } from "./topics";
import { useT } from "../../shared/language/useT";

export const HELP_PATH = "/dashboard/hilfe";

/** „?“ next to the heading of a page: the topic of „Hilfe“ about it. */
export const HelpLink = () => {
  const t = useT();
  const path = usePathname();
  const { viewer, isLoading } = useViewer();
  const { isOn } = useFeatures();
  if (isLoading || !isOn("helpPages") || path.startsWith(HELP_PATH)) {
    return null;
  }
  const topic = topicFor(path, viewer, isOn);
  const label = t(topic ? `Hilfe: ${topic.title}` : "Hilfe");
  return (
    <Link
      href={topic ? `${HELP_PATH}/${topic.key}` : HELP_PATH}
      title={label}
      className={`-my-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900 ${focusRing}`}
    >
      <CircleHelp className="h-5 w-5" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </Link>
  );
};

export default HelpLink;
