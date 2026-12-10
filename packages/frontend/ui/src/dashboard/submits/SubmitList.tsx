import {
  useAddSubmitMutation,
  useGetSubmitsQuery,
  useDeleteSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import { Filter, Loader2, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useMessages } from "next-intl";
import { createQuestionElement } from "../../shared/funnel/utils/CreateElements";
import { AccessRequestsCard } from "../accessRequests/AccessRequestsCard";
import {
  DEFAULT_SUBMIT_LIST_FILTERS,
  buildServiceFacets,
  filterSubmits,
  getSubmitStatusView,
  hasActiveSubmitFilters,
  parseStoredSubmitFilters,
  type SubmitListFilters,
} from "./submitFilters";
import {
  GROUP_PREVIEW_COUNT,
  countLabel,
  groupSubmitsByStatus,
} from "./submitOverview";
import { SubmitCard } from "./overview/SubmitCard";
import { StatusCards } from "./overview/StatusCards";
import { TeamApplicationsCard } from "./overview/TeamApplicationsCard";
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

const inputClassName =
  "h-10 rounded-lg border border-synergy-light-grey bg-white text-sm text-gray-700 shadow-sm focus:border-synergy-light-blue focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30";

/**
 * /dashboard: the overview in cards. On top what waits for the user
 * (Anträge auf Zugriff, Montageteam-Anträge), then one tile per status (the
 * current step) that filters, search and filters, and the Anfragen as cards
 * grouped by status.
 */
export const SubmitList = (props: SubmitListProps) => {
  const user = useUser();
  // Rights come from MongoDB (/api/dashboard/me), not from Clerk metadata.
  const { isAdmin, isMontageAdmin, hasRight } = useAccess();
  const canCreate = hasRight("all:*", "submit:*");
  const messages: any = useMessages();
  const {
    data: submits = { success: false, data: [] },
    isLoading,
    error,
  } = useGetSubmitsQuery();

  const [addSubmit, { isLoading: isAddSubmitLoading }] = useAddSubmitMutation();
  const [deleteSubmit, { isLoading: isDeleteSubmitLoading }] =
    useDeleteSubmitMutation();

  const [deletedSubmitId, setDeletedSubmitId] = useState<string | null>(null);
  const [filters, setFilters] = useState<SubmitListFilters>(readStoredFilters);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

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

  const [newSubmit, setNewSubmit] = useState<Partial<any>>({
    title: "",
    data: questionElementKeys.reduce(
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
    ),
    // No status and no visibility: the status is the current step (none
    // yet), and an Anfrage is only ever seen by its participants.
    emailAddress:
      user?.user?.primaryEmailAddress?.emailAddress || "office@synergie.cc",
  });

  const createNewSubmit = async () => {
    if (!newSubmit.title?.trim() || isAddSubmitLoading) return;
    setCreateError(null);
    const result = await addSubmit(newSubmit);
    if ("error" in result) {
      setCreateError("Das Projekt konnte nicht angelegt werden.");
      return;
    }
    setNewSubmit({ ...newSubmit, title: "" });
    setIsCreateOpen(false);
  };

  const submitItems = useMemo(
    () => (Array.isArray(submits.data) ? submits.data : []),
    [submits.data]
  );

  // The tiles count every Anfrage; the cards below only the filtered ones.
  const allGroups = useMemo(
    () => groupSubmitsByStatus(submitItems),
    [submitItems]
  );

  const serviceFacets = useMemo(
    () => buildServiceFacets(submitItems),
    [submitItems]
  );

  const filteredSubmits = useMemo(
    () => filterSubmits(submitItems, filters),
    [filters, submitItems]
  );

  const groups = useMemo(
    () => groupSubmitsByStatus(filteredSubmits),
    [filteredSubmits]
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
    if (
      !window.confirm(
        "Anfrage wirklich löschen? Ein geplanter Montagetermin wird dabei ebenfalls gelöscht und die Tage werden wieder frei."
      )
    )
      return;
    setDeletedSubmitId(item._id);
    deleteSubmit(item._id);
  };

  if (error) {
    return (
      <div className="mt-12 flex h-full flex-col items-center justify-center gap-2 p-4">
        <p className="text-lg font-bold text-red-500">
          Ein Fehler ist aufgetreten.
        </p>
        <p className="text-gray-500">
          Bitte laden Sie die Seite neu oder versuchen Sie es später erneut.
        </p>
      </div>
    );
  }

  if (isLoading)
    return (
      <div className="mt-12 flex animate-pulse flex-col gap-6 p-4 lg:p-6">
        <div className="h-8 w-48 rounded bg-gray-200"></div>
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
        <span className="sr-only">Wird geladen…</span>
      </div>
    );

  return (
    <div className="mt-12 flex flex-col gap-6 p-4 lg:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Übersicht</h1>
          <p className="text-sm text-gray-500" aria-live="polite">
            {countLabel(submitItems.length)}
            {isFiltered && ` · ${filteredSubmits.length} passen zu den Filtern`}
          </p>
        </div>
        {canCreate && !isCreateOpen && (
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-synergy-light-blue px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-synergy-light-blue/90 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Neues Projekt
          </button>
        )}
      </header>

      {canCreate && isCreateOpen && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            createNewSubmit();
          }}
          className="flex flex-col gap-3 rounded-2xl border border-synergy-light-grey bg-white p-4 shadow-sm sm:flex-row sm:flex-wrap sm:items-end"
        >
          <label className="flex flex-1 flex-col gap-1 text-sm">
            <span className="font-medium text-gray-700">Projektname</span>
            <input
              type="text"
              autoFocus
              required
              maxLength={200}
              placeholder="Zum Beispiel: Dachsanierung Müller"
              value={newSubmit.title}
              onChange={(event) =>
                setNewSubmit({ ...newSubmit, title: event.target.value })
              }
              className={`${inputClassName} px-3`}
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isAddSubmitLoading || !newSubmit.title?.trim()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-synergy-light-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-synergy-light-blue/90 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAddSubmitLoading && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Anlegen
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreateOpen(false);
                setCreateError(null);
              }}
              className="inline-flex h-10 items-center rounded-lg border border-synergy-light-grey bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
            >
              Abbrechen
            </button>
          </div>
          {createError && (
            <p className="text-sm text-red-600 sm:basis-full" role="alert">
              {createError}
            </p>
          )}
        </form>
      )}

      {/* What waits for the user: shown only when there is something. */}
      <div className="flex flex-col gap-3 empty:hidden lg:flex-row lg:items-start">
        <AccessRequestsCard className="lg:flex-[2]" />
        {isMontageAdmin && <TeamApplicationsCard className="lg:flex-1" />}
      </div>

      {submitItems.length > 0 && (
        <StatusCards
          items={allGroups.map((group) => ({
            key: group.key,
            label: group.label,
            color: group.color,
            count: group.submits.length,
          }))}
          total={submitItems.length}
          selected={selectedStatus}
          onSelect={(key) => setFilter("status", key)}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex min-w-[16rem] flex-1 items-center">
          <span className="sr-only">Anfragen durchsuchen</span>
          <Search
            className="pointer-events-none absolute left-3 h-4 w-4 text-gray-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={filters.query}
            onChange={(event) => setFilter("query", event.target.value)}
            placeholder="Suchen: Name, E-Mail, Telefon, Adresse, Projekt"
            maxLength={200}
            className={`${inputClassName} w-full pl-9 pr-3`}
          />
        </label>

        {(serviceFacets.length > 0 || filters.service !== "all") && (
          <label className="flex min-w-0 max-w-full items-center">
            <span className="sr-only">Nach Leistung filtern</span>
            <select
              value={filters.service}
              onChange={(event) => setFilter("service", event.target.value)}
              className={`${inputClassName} max-w-full py-0 pl-3 pr-8 ${
                filters.service === "all"
                  ? ""
                  : "border-synergy-light-blue ring-1 ring-synergy-light-blue"
              }`}
            >
              <option value="all">Alle Leistungen</option>
              {filters.service !== "all" &&
                !serviceFacets.some((group) =>
                  group.options.some((option) => option.key === filters.service)
                ) && (
                  <option value={filters.service}>
                    Gewählte Leistung (kommt nicht mehr vor)
                  </option>
                )}
              {serviceFacets.map((group) => (
                <optgroup key={group.group} label={group.group}>
                  {group.options.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label} ({option.count})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}

        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <label className="flex items-center gap-1">
            <span>Eingang von</span>
            <input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(event) => setFilter("from", event.target.value)}
              className={`${inputClassName} px-2`}
            />
          </label>
          <label className="flex items-center gap-1">
            <span>bis</span>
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
            className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-medium text-synergy-light-blue transition-colors hover:bg-synergy-light-grey focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Alle Filter zurücksetzen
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
              {!isFiltered || submitItems.length === 0
                ? "Noch keine Anfragen vorhanden."
                : "Keine Anfragen passen zu den gewählten Filtern."}
            </p>
            {isFiltered && submitItems.length > 0 && (
              <p className="mt-1 text-sm text-gray-500">
                Ändern Sie die Suche oder setzen Sie die Filter zurück.
              </p>
            )}
          </div>
          {isFiltered && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg bg-synergy-light-blue px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-synergy-light-blue/90 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Filter zurücksetzen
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
                  <span className="truncate">{group.label}</span>
                  <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-500">
                    {group.submits.length}
                  </span>
                </h2>
                {!isFiltered && group.submits.length > GROUP_PREVIEW_COUNT && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    className="shrink-0 text-sm font-medium text-synergy-light-blue hover:underline"
                  >
                    {isExpanded
                      ? "Weniger anzeigen"
                      : `Alle ${group.submits.length} anzeigen`}
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {shown.map((item: any) => (
                  <SubmitCard
                    key={item._id}
                    submit={item}
                    fallbackLabel={getSubmitFallbackLabel(item)}
                    color={getSubmitStatusView(item).color}
                    canDelete={isAdmin}
                    isDeleting={
                      isDeleteSubmitLoading && deletedSubmitId === item._id
                    }
                    onDelete={() => onDelete(item)}
                  />
                ))}
              </div>
              {hidden > 0 && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  className="self-start text-sm font-medium text-gray-500 hover:text-synergy-light-blue"
                >
                  + {hidden} weitere
                </button>
              )}
            </section>
          );
        })
      )}
    </div>
  );
};

export default SubmitList;
