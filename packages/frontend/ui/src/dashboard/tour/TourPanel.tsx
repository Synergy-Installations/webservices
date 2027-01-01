"use client";

import { useEffect, useState } from "react";
import {
  filled,
  isPage,
  type TourChapter,
  type TourProject,
  type TourStep,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import {
  usePathname,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText } from "../offers/fields";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { useTour } from "./context";
import { isFarDown } from "./places";
import { Spoken, TourCard } from "./TourCard";
import { TourMark } from "./TourMark";
import { usePlace } from "./usePlace";

/**
 * What to do now, next to the page it is done on. It goes on by itself when
 * it is done; whoever does not want to passes it over.
 */
export const TourPanel = ({
  step,
  chapter,
  index,
  count,
  project,
}: {
  step: TourStep;
  chapter: TourChapter;
  index: number;
  count: number;
  project: TourProject | null;
}) => {
  const t = useT();
  const path = usePathname();
  const router = useRouter();
  const { act, next, isBusy, problem, openWindow } = useTour();
  const isInAssistant = !!step.isInAssistant;
  const { box, isInMenu, isMissing, jump } = usePlace(
    isInAssistant ? undefined : step.places
  );
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const read = () => setHeight(window.innerHeight);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  const page = step.page && filled(step.page, project);
  const isElsewhere = !!page && !box && !isPage(path, page);
  const isGone = isMissing && !isElsewhere;
  return (
    <>
      {box && <TourMark box={box} layer={isInMenu ? "menu" : "page"} />}
      <TourCard
        title={t(step.title)}
        above={`${t(chapter.title)} · ${t(`Schritt ${index} von ${count}`)}`}
        isUp={isFarDown(box, height)}
        closeLabel={t("Rundgang später fortsetzen")}
        onClose={() => void act({ do: "pause" })}
      >
        <Spoken>
          {t(step.title)}. {t(step.text)}
        </Spoken>
        <p className="mt-1 text-sm">{t(step.text)}</p>
        {isGone && (
          <p role="status" className="mt-2 text-sm text-gray-700">
            {t(
              "Diese Stelle ist hier gerade nicht zu sehen. Gehen Sie einfach weiter."
            )}
          </p>
        )}
        <ProblemText className="mt-2">{t(problem)}</ProblemText>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {isElsewhere && (
            <ActionButton variant="primary" onClick={() => router.push(page)}>
              {t("Bring mich hin")}
            </ActionButton>
          )}
          {isInAssistant && (
            <ActionButton variant="primary" onClick={openWindow}>
              {t("Assistent öffnen")}
            </ActionButton>
          )}
          {box && (
            <button
              type="button"
              onClick={jump}
              className={`sr-only focus:not-sr-only focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-lg focus:px-3 focus:text-sm focus:font-medium focus:text-cyan-800 ${focusRing}`}
            >
              {t("Zur Stelle springen")}
            </button>
          )}
          <ActionButton
            variant={isGone ? "primary" : "quiet"}
            isBusy={isBusy}
            onClick={next}
          >
            {t(
              problem ? "Noch einmal" : isGone ? "Weiter" : "Schritt auslassen"
            )}
          </ActionButton>
        </div>
      </TourCard>
    </>
  );
};

export default TourPanel;
