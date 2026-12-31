"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Search } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const SearchDialog = dynamic(() => import("./SearchDialog"), { ssr: false });

/** „Suche“ in the header, and Cmd/Ctrl+K everywhere in the dashboard. */
export const SearchButton = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { isOn } = useFeatures();
  const isThere = isOn("globalSearch");
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isThere) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "k" &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault();
        setIsOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isThere]);

  if (!isThere) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title={t("Suche (Strg oder ⌘ und K)")}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing} ${className}`}
      >
        <Search className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">{t("Suche")}</span>
      </button>
      {isOpen && <SearchDialog onClose={() => setIsOpen(false)} />}
    </>
  );
};
