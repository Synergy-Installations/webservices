"use client";

import { useSearchQuery } from "@com.synergy/frontend-backend-dashboard/api/search";
import {
  SEARCH_KINDS,
  SEARCH_LIMITS,
  type SearchHit,
  type SearchKind,
} from "@com.synergy/frontend-backend-dashboard/daily/search";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { problemOf } from "../offers/problem";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { useViewer } from "../shared/viewer";
import { findPages } from "./searchPages";

const WAIT_MS = 250;
/** While projects are put into the index for the first time. */
const BUILDING_MS = 1_500;

/** The text, once nobody typed for a moment. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), WAIT_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

const KINDS = Object.keys(SEARCH_KINDS) as SearchKind[];

/** One field over everything the person may see. */
export const SearchDialog = ({ onClose }: { onClose: () => void }) => {
  const [text, setText] = useState("");
  /** „Alle anzeigen“ of one kind. */
  const [kind, setKind] = useState<SearchKind | null>(null);
  const [active, setActive] = useState(0);
  const query = useSettled(text.trim());
  const isLongEnough = query.length >= SEARCH_LIMITS.query;
  const { viewer } = useViewer();
  const { isOn } = useFeatures();
  const router = useRouter();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeNow = useRef(onClose);
  closeNow.current = onClose;

  const [isBuilding, setIsBuilding] = useState(false);
  const { currentData, error, isFetching } = useSearchQuery(
    { query, ...(kind ? { kind } : {}) },
    {
      skip: !isLongEnough || kind === "setting",
      pollingInterval: isBuilding ? BUILDING_MS : 0,
    }
  );
  const answer = currentData?.data;
  const pending = answer?.pending ?? 0;
  useEffect(() => setIsBuilding(pending > 0), [pending]);

  // The browser keeps the focus inside, and Escape closes.
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const pages = useMemo(
    () => (isLongEnough ? findPages(query, viewer, isOn) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- both are new objects each time
    [query, isLongEnough]
  );
  const groups = useMemo(() => {
    const limit = kind ? SEARCH_LIMITS.shownAlone : SEARCH_LIMITS.shown;
    return KINDS.filter((key) => !kind || key === kind)
      .map((key) => {
        const all: SearchHit[] =
          key === "setting"
            ? pages
            : (answer?.hits ?? []).filter((hit) => hit.kind === key);
        return {
          key,
          hits: all.slice(0, limit),
          hasMore: !kind && all.length >= SEARCH_LIMITS.shown,
        };
      })
      .filter(({ hits }) => hits.length);
  }, [answer, pages, kind]);
  const hits = groups.flatMap((group) => group.hits);
  useEffect(() => setActive(0), [query, kind]);
  const chosen = hits[Math.min(active, hits.length - 1)];
  const optionId = (hit: SearchHit) => `${id}-${hit.kind}-${hit.id}`;

  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!hits.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (active + step + hits.length) % hits.length;
      setActive(next);
      document
        .getElementById(optionId(hits[next]))
        ?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && chosen) {
      event.preventDefault();
      router.push(chosen.path);
      onClose();
    }
  };
  const isWaiting =
    isLongEnough && kind !== "setting" && (isFetching || query !== text.trim());

  return (
    <dialog
      ref={dialog}
      aria-label="Suche"
      // Comes late: by then the window can be open again.
      onClose={() => dialog.current?.open || closeNow.current()}
      onClick={(event) => {
        // Next to the window.
        if (event.target === dialog.current) closeNow.current();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-white p-0 shadow-xl backdrop:bg-black/40 sm:mx-auto sm:mt-[10vh] sm:h-auto sm:max-h-[75vh] sm:max-w-2xl sm:rounded-xl"
    >
      <div className="flex h-full max-h-[inherit] flex-col">
        <div className="flex items-center gap-2 border-b border-gray-200 px-3">
          <Search
            className="h-5 w-5 shrink-0 text-gray-500"
            aria-hidden="true"
          />
          <input
            type="search"
            role="combobox"
            aria-label="Wonach suchen Sie?"
            aria-expanded={hits.length > 0}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={chosen && optionId(chosen)}
            autoFocus
            autoComplete="off"
            maxLength={SEARCH_LIMITS.queryLength}
            placeholder="Name, Ort, Nummer, Nachricht …"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setKind(null);
            }}
            onKeyDown={onKey}
            className="h-14 min-w-0 flex-1 border-0 bg-transparent p-0 text-base text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-0 [&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Suche schließen"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {kind && (
            <button
              type="button"
              onClick={() => setKind(null)}
              className={buttonClasses("quiet", "mb-1")}
            >
              Wieder alles zeigen
            </button>
          )}
          <div role="status" className="px-2 text-sm text-gray-600">
            {!isLongEnough ? (
              <p className="py-3">
                Mindestens zwei Zeichen. Mehrere Wörter machen es genauer.
              </p>
            ) : error ? (
              <p className="py-3 text-red-700">{problemOf(error).message}</p>
            ) : !hits.length ? (
              <p className="py-3">
                {isWaiting ? "Wird gesucht…" : `Nichts gefunden zu „${query}“.`}
              </p>
            ) : (
              answer?.isSimilar && (
                <p className="py-2">
                  Genau so steht es nirgends. Das klingt ähnlich:
                </p>
              )
            )}
            {pending > 0 && isLongEnough && (
              <p className="py-2">
                {pending === 1
                  ? "Eine Anfrage kommt noch dazu"
                  : `${pending} Anfragen kommen noch dazu`}
                , einen Moment …
              </p>
            )}
          </div>
          <div role="listbox" id={`${id}-list`} aria-label="Gefunden">
            {groups.map((group) => (
              <div
                key={group.key}
                role="group"
                aria-labelledby={`${id}-${group.key}`}
                className="pb-2"
              >
                <div className="flex items-center justify-between gap-2 px-2">
                  <h3
                    id={`${id}-${group.key}`}
                    className="py-2 text-sm font-semibold text-gray-600"
                  >
                    {SEARCH_KINDS[group.key]}
                  </h3>
                  {group.hasMore && (
                    <button
                      type="button"
                      onClick={() => setKind(group.key)}
                      className={buttonClasses("quiet")}
                    >
                      Mehr
                      <span className="sr-only">
                        {" "}
                        aus {SEARCH_KINDS[group.key]}
                      </span>
                    </button>
                  )}
                </div>
                {group.hits.map((hit) => (
                  <Link
                    key={hit.id}
                    id={optionId(hit)}
                    role="option"
                    aria-selected={hit === chosen}
                    tabIndex={-1}
                    href={hit.path}
                    onClick={onClose}
                    onMouseMove={() => setActive(hits.indexOf(hit))}
                    className={`block min-h-[44px] rounded-lg px-2 py-2 ${
                      hit === chosen ? "bg-gray-100" : ""
                    }`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 break-words font-medium text-gray-900">
                        {hit.title}
                      </span>
                      {hit.at && (
                        <span className="shrink-0 text-xs text-gray-600">
                          {formatDay(hit.at.slice(0, 10))}
                        </span>
                      )}
                    </span>
                    {hit.detail && (
                      <span className="block break-words text-sm text-gray-600">
                        {hit.detail}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </dialog>
  );
};

export default SearchDialog;
