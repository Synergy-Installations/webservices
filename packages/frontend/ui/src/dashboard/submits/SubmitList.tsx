import {
  useGetSubmitsQuery,
  useDeleteSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import { Filter, Plus, Search, X } from "lucide-react";
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useMessages } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { usePageTitle } from "../shared/page/usePageTitle";
import { HelpLink } from "../daily/help/HelpLink";
import { NEW_SUBMIT_HREF } from "../shared/layout/menu";
import { createQuestionElement } from "../../shared/funnel/utils/CreateElements";
import { answerText } from "../orders/answerText";
import { useStepTexts } from "../steps/useStepTexts";
import { type HomeTile, tileRows, visibleTiles } from "../builder/homeTiles";
import { useArrangement } from "../builder/useArrangement";
import { useViewer } from "../shared/viewer";
import {
  DEFAULT_SUBMIT_LIST_FILTERS,
  buildServiceFacets,
  filterSubmits,
  getOwnFieldValues,
  getProjectServices,
  getSubmitServices,
  getSubmitStatusView,
  statusLabel,
  hasActiveSubmitFilters,
  parseStoredSubmitFilters,
  type SubmitListFilters,
} from "./submitFilters";
import {
  GROUP_PREVIEW_COUNT,
  countLabel,
  groupSubmitsByStatus,
} from "./submitOverview";
import { useUnread, useUnreadUpdates } from "../messages/useUnread";
import { SubmitCard } from "./overview/SubmitCard";
import { FacetSelect, inputClassName } from "./overview/FacetSelect";
import { StatusCards } from "./overview/StatusCards";
import { ElsewhereNote } from "./overview/ElsewhereNote";
import { serviceNames } from "../services/projectServices";
import { useServices } from "../services/useServices";
import { SampleNote } from "../portal/SampleNote";
import { NewSubmitForm } from "./NewSubmitForm";
import { useT } from "../shared/language/useT";
/* eslint-disable-next-line */
export interface SubmitListProps {}

/** Filters live in the browser tab, so they survive opening an inquiry. */
const FILTER_STORAGE_KEY = "synergie.dashboard.submitListFilters.v1";

const readStoredFilters = (): SubmitListFilters => {
  if (typeof window === "undefined") return DEFAULT_SUBMIT_LIST_FILTERS;
  try {
    return parseStoredSubmitFilters(
      window.sessionStorage.getItem(FILTER_STORAGE_KEY)
    );
  } catch {
    return DEFAULT_SUBMIT_LIST_FILTERS;
  }
};

const ListSkeleton = () => {
  const t = useT();
  return (
    <div role="status" className="flex animate-pulse flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-[5.5rem] rounded-xl bg-gray-200" />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-[8.5rem] rounded-xl bg-gray-200" />
        ))}
      </div>
      <span className="sr-only">{t("Wird geladen…")}</span>
    </div>
  );
};

/**
 * /dashboard: the overview in cards. On top what waits for the user
 * (Anträge auf Zugriff, Montageteam-Anträge), then one tile per status (the
 * current step) that filters, search and filters, and the Anfragen as cards
 * grouped by status.
 */
export const SubmitList = (props: SubmitListProps) => {
  const t = useT();
  usePageTitle(t("Übersicht"));
  // Rights come from MongoDB (/api/dashboard/me), not from Clerk metadata.
  const { isAdmin, hasRight } = useAccess();
  const { viewer } = useViewer();
  const { isOn } = useFeatures();
  const { home, ownHome } = useArrangement();
  const canCreate = hasRight("all:*", "submit:*");
  const seesServices = hasRight("all:*", "all:submits", "submit:*");
  const messages: any = useMessages();
  const unread = useUnread();
  useUnreadUpdates();
  const { data: loaded, isLoading, error } = useGetSubmitsQuery();

  const [
    deleteSubmit,
    { isLoading: isDeleteSubmitLoading, error: deleteError },
  ] = useDeleteSubmitMutation();

  const [deletedSubmitId, setDeletedSubmitId] = useState<string | null>(null);
  const [filters, setFilters] = useState<SubmitListFilters>(readStoredFilters);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  // In the address, so the menu can open „Neue Anfrage“ too.
  const router = useRouter();
  const isCreateOpen = useSearchParams()?.get("neu") === "1";
  const setIsCreateOpen = (open: boolean) =>
    router.replace(open ? NEW_SUBMIT_HREF : "/dashboard", { scroll: false });

  const setFilter = (key: keyof SubmitListFilters, value: string) =>
    setFilters((previous) => ({ ...previous, [key]: value }));
  const resetFilters = () => setFilters(DEFAULT_SUBMIT_LIST_FILTERS);
  const toggleGroup = (key: string) =>
    setExpandedGroups((previous) =>
      previous.includes(key)
        ? previous.filter((entry) => entry !== key)
        : [...previous, key]
    );

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        FILTER_STORAGE_KEY,
        JSON.stringify(filters)
      );
    } catch {
      // Storage can be unavailable (private mode); filters then reset on reload.
    }
  }, [filters]);

  const questionElementsRaw = messages.LandingPage.ContactUs.Funnel.questions;
  const questionElementKeys = Object.keys(questionElementsRaw);
  const useKey = false;
  const useStrings = true;
  const useSelected = false;

  // The empty questionnaire of the funnel for „Neue Anfrage“: the office
  // can fill it in later on the project page („Alle Angaben“).
  const [questionnaire] = useState<Record<string, unknown>>(() =>
    questionElementKeys.reduce(
      (acc: Record<string, any>, questionKey: string) => {
        const key = `${questionKey}-${Math.random().toString(36).substring(2, 7)}`;
        acc[questionKey] = createQuestionElement(
          useKey ? questionElementsRaw[questionKey].uid : key,
          questionElementsRaw[questionKey],
          useKey,
          useStrings,
          useSelected,
          ["initialLoad"],
          false
        );
        return acc;
      },
      {}
    )
  );

  // The sample project counts nowhere: it stands above the list.
  const [submitItems, sample] = useMemo(() => {
    const all: any[] = Array.isArray(loaded?.data) ? loaded.data : [];
    return [
      all.filter((item) => !item.isSample),
      all.find((item) => item.isSample),
    ];
  }, [loaded?.data]);

  const { entries: stepOrder } = useStepTexts();
  // The tiles count every Anfrage; the cards below only the filtered ones.
  const allGroups = useMemo(
    () => groupSubmitsByStatus(submitItems, stepOrder),
    [submitItems, stepOrder]
  );

  // Only the office knows them all; others see those of their projects.
  const hasServices = isOn("services");
  const offered = useServices({ skip: !seesServices });
  const servicesOfSubmit = useCallback(
    (submit: any) => [
      ...(hasServices
        ? getProjectServices(submit, offered, t("Leistung", "Angebot"))
        : []),
      ...getSubmitServices(submit),
    ],
    [hasServices, offered, t]
  );
  const serviceFacets = useMemo(
    () => buildServiceFacets(submitItems, servicesOfSubmit),
    [servicesOfSubmit, submitItems]
  );

  const ownFacets = useMemo(
    () => buildServiceFacets(submitItems, getOwnFieldValues),
    [submitItems]
  );

  const filteredSubmits = useMemo(
    () => filterSubmits(submitItems, filters, servicesOfSubmit),
    [filters, servicesOfSubmit, submitItems]
  );

  const groups = useMemo(
    () => groupSubmitsByStatus(filteredSubmits, stepOrder),
    [filteredSubmits, stepOrder]
  );

  const isFiltered = hasActiveSubmitFilters(filters);
  const selectedStatus = filters.status;

  // A status filter kept from before may no longer exist (the status is now
  // the current step, or nobody has this status any more): show everything
  // instead of an empty list.
  const isUnknownStatusFilter =
    submitItems.length > 0 &&
    selectedStatus !== "all" &&
    !allGroups.some((group) => group.key === selectedStatus);
  useEffect(() => {
    if (isUnknownStatusFilter) {
      setFilters((previous) => ({ ...previous, status: "all" }));
    }
  }, [isUnknownStatusFilter]);

  const getSubmitFallbackLabel = (item: any): number =>
    submitItems.findIndex((submitItem: any) => submitItem._id === item._id) +
      1 || 1;

  const onDelete = (item: any) => {
    setDeletedSubmitId(item._id);
    deleteSubmit(item._id);
  };

  // The parts of the start page that are not tiles of their own.
  const parts: Record<string, React.ReactNode> = {
    status: submitItems.length > 0 && (
      <StatusCards
        items={allGroups.map((group) => ({
          key: group.key,
          label: statusLabel(group, t),
          color: group.color,
          count: group.submits.length,
        }))}
        total={submitItems.length}
        selected={selectedStatus}
        onSelect={(key) => setFilter("status", key)}
      />
    ),
    submits: loaded && (
      <>
        {sample && <SampleNote submit={sample} isLinked />}
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex min-w-[16rem] flex-1 items-center">
            <span className="sr-only">{t("Anfragen durchsuchen")}</span>
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-gray-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.query}
              onChange={(event) => setFilter("query", event.target.value)}
              placeholder={t("Suchen: Name, E-Mail, Telefon, Adresse, Projekt")}
              maxLength={200}
              className={`${inputClassName} w-full pl-9 pr-3`}
            />
          </label>

          <FacetSelect
            label={t("Nach Leistung filtern")}
            all={t("Alle Leistungen")}
            gone={t("Gewählte Leistung (kommt nicht mehr vor)")}
            facets={serviceFacets}
            value={filters.service}
            onChange={(value) => setFilter("service", value)}
          />
          <FacetSelect
            label={t("Nach eigenen Feldern filtern")}
            all={t("Eigene Felder: alle")}
            gone={t("Gewählter Wert (kommt nicht mehr vor)")}
            facets={ownFacets}
            value={filters.own}
            onChange={(value) => setFilter("own", value)}
          />

          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <label className="flex items-center gap-1">
              <span>{t("Eingang von")}</span>
              <input
                type="date"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(event) => setFilter("from", event.target.value)}
                className={`${inputClassName} px-2`}
              />
            </label>
            <label className="flex items-center gap-1">
              <span>{t("bis")}</span>
              <input
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(event) => setFilter("to", event.target.value)}
                className={`${inputClassName} px-2`}
              />
            </label>
          </div>

          {isFiltered && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-medium text-cyan-700 transition-colors hover:bg-synergy-light-grey focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              {t("Alle Filter zurücksetzen")}
            </button>
          )}
        </div>

        {filteredSubmits.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-synergy-light-grey bg-gray-50 p-8 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-gray-400 shadow-sm">
              <Filter className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-semibold text-gray-900">
                {t(
                  !isFiltered || submitItems.length === 0
                    ? "Noch keine Anfragen vorhanden."
                    : "Keine Anfragen passen zu den gewählten Filtern."
                )}
              </p>
              {isFiltered && submitItems.length > 0 && (
                <p className="mt-1 text-sm text-gray-500">
                  {t("Ändern Sie die Suche oder setzen Sie die Filter zurück.")}
                </p>
              )}
            </div>
            {isFiltered && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-cyan-800 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                {t("Filter zurücksetzen")}
              </button>
            )}
          </div>
        ) : (
          groups.map((group, groupIndex) => {
            // Without filters each status shows its newest cards first; with
            // a search or filter every hit is shown.
            const isExpanded = isFiltered || expandedGroups.includes(group.key);
            const shown = isExpanded
              ? group.submits
              : group.submits.slice(0, GROUP_PREVIEW_COUNT);
            const hidden = group.submits.length - shown.length;
            const headingId = `status-group-${groupIndex}`;
            return (
              <section
                key={group.key}
                aria-labelledby={headingId}
                className="flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2
                    id={headingId}
                    className="flex min-w-0 items-center gap-2 text-sm font-semibold text-gray-700"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: group.color }}
                    ></span>
                    <span className="truncate">{statusLabel(group, t)}</span>
                    <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-500">
                      {group.submits.length}
                    </span>
                  </h2>
                  {!isFiltered &&
                    group.submits.length > GROUP_PREVIEW_COUNT && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        className="shrink-0 text-sm font-medium text-cyan-700 hover:underline"
                      >
                        {t(
                          isExpanded
                            ? "Weniger anzeigen"
                            : `Alle ${group.submits.length} anzeigen`
                        )}
                      </button>
                    )}
                </div>
                <div
                  data-tour="submit-list"
                  className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
                >
                  {shown.map((item: any) => (
                    <SubmitCard
                      key={item._id}
                      submit={item}
                      fallbackLabel={getSubmitFallbackLabel(item)}
                      color={getSubmitStatusView(item).color}
                      services={hasServices ? serviceNames(item) : ""}
                      unread={unread.ofSubmit(item._id)}
                      canDelete={isAdmin}
                      isDeleting={
                        isDeleteSubmitLoading && deletedSubmitId === item._id
                      }
                      problem={t(
                        deleteError && deletedSubmitId === item._id
                          ? answerText(
                              deleteError,
                              "Die Anfrage konnte nicht gelöscht werden. Bitte noch einmal versuchen."
                            )
                          : null
                      )}
                      onDelete={() => onDelete(item)}
                    />
                  ))}
                </div>
                {hidden > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    className="self-start text-sm font-medium text-gray-500 hover:text-cyan-700"
                  >
                    {t(`+ ${hidden} weitere`)}
                  </button>
                )}
              </section>
            );
          })
        )}
      </>
    ),
  };
  const smallTile = ({ key, Tile, isNarrow }: HomeTile) =>
    Tile && (
      <Tile key={key} className={isNarrow ? "lg:flex-1" : "lg:flex-[2]"} />
    );

  return (
    <div className="mt-12 flex flex-col gap-6 p-4 pb-24 lg:p-6 lg:pb-24">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-1">
            <h1 className="text-2xl font-bold text-gray-900">
              {t("Übersicht")}
            </h1>
            <HelpLink />
          </div>
          <p className="text-sm text-gray-500" aria-live="polite">
            {loaded && t(countLabel(submitItems.length))}
            {loaded &&
              isFiltered &&
              t(` · ${filteredSubmits.length} passen zu den Filtern`)}
          </p>
        </div>
        {canCreate && !isCreateOpen && (
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-cyan-800 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("Neue Anfrage")}
          </button>
        )}
      </header>

      {canCreate && isCreateOpen && (
        <NewSubmitForm
          questionnaire={questionnaire}
          onClose={() => setIsCreateOpen(false)}
        />
      )}

      {/* The form above stays, whatever becomes of the list. */}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          {t(
            loaded
              ? "Die Liste konnte nicht aktualisiert werden, sie ist vielleicht nicht auf dem neuesten Stand."
              : "Die Anfragen konnten nicht geladen werden. Bitte laden Sie die Seite neu oder versuchen Sie es später noch einmal."
          )}
        </p>
      )}
      {isLoading && <ListSkeleton />}

      <ElsewhereNote />

      {tileRows(visibleTiles(viewer, isOn, home, ownHome)).map((row) => {
        const [first] = row;
        return first.size === "small" ? (
          // What waits for the user: shown only when there is something.
          <div
            key={first.key}
            className="flex flex-col gap-3 empty:hidden lg:flex-row lg:items-start"
          >
            <Suspense fallback={null}>{row.map(smallTile)}</Suspense>
          </div>
        ) : (
          <Fragment key={first.key}>
            {first.Tile ? (
              <Suspense fallback={null}>
                <first.Tile />
              </Suspense>
            ) : (
              parts[first.key]
            )}
          </Fragment>
        );
      })}
    </div>
  );
};

export default SubmitList;
