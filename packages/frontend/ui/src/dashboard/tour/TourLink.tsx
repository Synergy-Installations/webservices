"use client";

import { ChevronRight, Route } from "lucide-react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton } from "../offers/fields";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { useTour } from "./context";
import { chaptersOf, progressText } from "./progress";
import { TOUR_PAGE } from "./TourNotes";

/** At the top of „Hilfe“: to all chapters. */
export const TourLink = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { tour } = useTour();
  if (!tour?.chapters.length) return null;
  return (
    <Link
      href={TOUR_PAGE}
      className={`flex min-h-[44px] items-center gap-3 rounded-xl border border-l-4 border-gray-200 border-l-synergy-light-blue bg-white p-4 shadow-sm hover:bg-gray-50 ${focusRing} ${className}`}
    >
      <Route className="h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-gray-900">
          {t("Rundgang")}
        </span>
        <span className="block text-sm text-gray-600">
          {t("Das Dashboard Schritt für Schritt ausprobieren.")}{" "}
          {t(progressText(tour))}
        </span>
      </span>
      <ChevronRight
        className="h-4 w-4 shrink-0 text-gray-400"
        aria-hidden="true"
      />
    </Link>
  );
};

/** Under a topic of „Hilfe“: the chapter about the same page. */
export const ShowTopic = ({ pages }: { pages: readonly string[] }) => {
  const t = useT();
  const { tour, act, isBusy } = useTour();
  const chapter =
    tour &&
    chaptersOf(tour).find((entry) =>
      // `*` is one part there and everything below here: the start counts.
      entry.pages.some((page) =>
        pages.some((other) =>
          [page, page.replace(/\/?\*$/, "")].includes(other)
        )
      )
    );
  return chapter ? (
    <p>
      <ActionButton
        icon={Route}
        isBusy={isBusy}
        onClick={() => void act({ do: "chapter", chapter: chapter.key })}
      >
        {t("Zeig mir das im Dashboard")}
      </ActionButton>
    </p>
  ) : null;
};
