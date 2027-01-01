"use client";

import { useEffect, useState } from "react";
import { useGetMeQuery } from "@com.synergy/frontend-backend-dashboard/meApi";
import { findChapter } from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import type { TourAction } from "@com.synergy/frontend-backend-dashboard/tour/state";
import { TOUR_MINUTES } from "@com.synergy/frontend-backend-dashboard/tour/tour";
import {
  Link,
  usePathname,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText } from "../offers/fields";
import { ModalWindow } from "../shared/page/ModalDialog";
import { linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { useTour } from "./context";
import { Spoken, TourCard } from "./TourCard";

export const TOUR_PAGE = "/dashboard/hilfe/rundgang";

/** Where a day begins. Who came over a link has something else to do. */
const HOME = ["/dashboard", "/dashboard/heute"];

/** On the first page, and not with a form open or something looked up. */
function useIsAtHome(): boolean {
  const path = usePathname();
  const [isPlain, setIsPlain] = useState(false);
  useEffect(() => {
    setIsPlain(!window.location.search && !window.location.hash);
  }, [path]);
  const me = useGetMeQuery().data?.data;
  // The company has to settle something first, and says so itself.
  const isBusy =
    !me || me.hasToAccept || me.needsPlan || me.awaitsRelease || me.deleteFrom;
  return HOME.includes(path) && isPlain && !isBusy;
}

/**
 * What the „Rundgang“ says while nobody is going round: the offer on the
 * first day, a new chapter, one that was left open, and the end.
 */
export const TourNotes = ({
  ended,
  onSeen,
}: {
  ended: "chapter" | "tour" | null;
  onSeen: () => void;
}) => {
  const t = useT();
  const { tour, act, isBusy, problem } = useTour();
  const isAtHome = useIsAtHome();
  if (!tour) return null;
  const run = (action: TourAction) => () => void act(action);
  const problemText = <ProblemText className="mt-2">{t(problem)}</ProblemText>;

  if (ended) {
    const text = t(
      ended === "tour"
        ? "Sie kennen jetzt das Wichtigste. Alle Kapitel finden Sie unter „Hilfe“ wieder."
        : "Das Kapitel ist fertig. Die anderen finden Sie unter „Hilfe“."
    );
    return (
      <TourCard
        title={t("Geschafft!")}
        closeLabel={t("Schließen")}
        onClose={onSeen}
      >
        <Spoken>
          {t("Geschafft!")} {text}
        </Spoken>
        <p className="mt-1 text-sm">{text}</p>
        <Link
          href={TOUR_PAGE}
          onClick={onSeen}
          className={`mt-2 inline-flex min-h-[44px] items-center text-sm ${linkClasses}`}
        >
          {t("Alle Kapitel")}
        </Link>
      </TourCard>
    );
  }
  if (!isAtHome || !tour.chapters.length) return null;

  if (tour.isDue) {
    const isOffice = ["admin", "office"].includes(tour.viewer.kind);
    return (
      <ModalWindow
        title={t("Willkommen!")}
        onClose={run({ do: "later" })}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md rounded-2xl"
      >
        {tour.welcome && (
          <p className="mb-3 whitespace-pre-line text-gray-900">
            {tour.welcome}
          </p>
        )}
        <p className="text-gray-900">
          {t(
            isOffice
              ? "Wir zeigen Ihnen das Dashboard an einem erfundenen Projekt. Sie probieren alles selbst aus, auch den Assistenten, und es geht nichts hinaus."
              : tour.viewer.kind === "customer" || !tour.project
                ? "Wir zeigen Ihnen kurz, wo Sie was finden."
                : "Wir zeigen Ihnen das Dashboard an Ihrem eigenen Projekt. Geändert wird dabei nichts."
          )}{" "}
          {t(
            `Das dauert etwa ${TOUR_MINUTES[tour.viewer.kind]} Minuten, und Sie können jederzeit aufhören.`
          )}
        </p>
        {problemText}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <ActionButton
            variant="primary"
            isBusy={isBusy}
            onClick={run({ do: "start" })}
          >
            {t("Rundgang starten")}
          </ActionButton>
          <ActionButton isBusy={isBusy} onClick={run({ do: "later" })}>
            {t("Später")}
          </ActionButton>
          <ActionButton
            variant="quiet"
            isBusy={isBusy}
            onClick={run({ do: "skip" })}
          >
            {t("Überspringen")}
          </ActionButton>
        </div>
        <p className="mt-3 text-sm text-gray-600">
          {t("Sie finden ihn jederzeit unter „Hilfe“ wieder.")}
        </p>
      </ModalWindow>
    );
  }

  if (tour.state.status === "running") {
    return (
      <TourCard
        title={t("Ihr Rundgang ist noch offen")}
        closeLabel={t("Nicht jetzt")}
        onClose={run({ do: "pause" })}
      >
        {problemText}
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton
            variant="primary"
            isBusy={isBusy}
            onClick={run({ do: "resume" })}
          >
            {t("Weitermachen")}
          </ActionButton>
          <ActionButton isBusy={isBusy} onClick={run({ do: "pause" })}>
            {t("Nicht jetzt")}
          </ActionButton>
        </div>
      </TourCard>
    );
  }

  const isNew = findChapter(tour.news[0]);
  return isNew ? (
    <TourCard
      title={t(isNew.title)}
      above={t("Neu: kurzes Kapitel")}
      closeLabel={t("Nicht jetzt")}
      onClose={run({ do: "skip" })}
    >
      <p className="mt-1 text-sm">{t(isNew.short)}</p>
      {problemText}
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton
          variant="primary"
          isBusy={isBusy}
          onClick={run({ do: "chapter", chapter: isNew.key })}
        >
          {t("Ansehen")}
        </ActionButton>
        <ActionButton isBusy={isBusy} onClick={run({ do: "skip" })}>
          {t("Nicht jetzt")}
        </ActionButton>
      </div>
    </TourCard>
  ) : null;
};

export default TourNotes;
