"use client";

import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ChevronLeft,
  List,
  MapPin,
  MoreHorizontal,
  User,
  Wrench,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { SubmitKeepingWindow } from "../assistant/KeepingFields";
import { OfficeChats } from "../assistant/OfficeChats";
import { HelpLink } from "../daily/help/HelpLink";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { usePageTitle } from "../shared/page/usePageTitle";
import { serviceNames } from "../services/projectServices";
import { ProjectServicesDialog } from "../services/ProjectServicesDialog";
import { SampleNote } from "../portal/SampleNote";
import { StatusBadge } from "../shared/page/StatusBadge";
import { addressLine } from "./detail/contactLinks";
import { progressBadge } from "./detail/submitProgress";
import { SubmitProgressBar } from "./detail/SubmitProgressBar";
import { SubmitTitleForm } from "./detail/SubmitTitleForm";
import { useSubmitPage } from "./detail/useSubmitPage";
import { getSubmitTitle, SubmitLoadError } from "./submitDisplay";
import { getSubmitFormInputValueByUid } from "./submitFilters";
import { activeSubmitTab } from "./tabs/activeSubmitTab";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface SubmitSingleProps {
  params: { id: string };
  /** Pages with a list at the side: on a phone the header opens it. */
  stepsListOpen?: boolean;
  setStepsListOpen?: (open: boolean) => void;
}

const menuItemClasses =
  "flex min-h-[44px] w-full items-center rounded-lg px-3 py-2 text-left text-sm text-gray-800 data-[focus]:bg-gray-100";

/**
 * Header of every page of an Anfrage: the way back, title, customer and
 * address, where it stands. Rare actions are behind „Mehr“.
 */
export const SubmitSingle = ({
  params: { id },
  stepsListOpen,
  setStepsListOpen,
}: SubmitSingleProps) => {
  const t = useT();
  const {
    submit,
    progress,
    isLoading,
    isProgressLoading,
    error,
    mayRename,
    role,
    isCustomer,
  } = useSubmitPage(id);
  const access = useAccess();
  const { isAdmin, canEditManualEntry } = access;
  const { isOn } = useFeatures();
  const mayClose = role === "office" && isOn("projectClosing");
  // Both rules are the server's; it checks them again.
  const mayKeep =
    isOn("dashboardAssistant") && canEditManualEntry(submit, isCustomer);
  const mayReadChats = isAdmin && isOn("assistantOfficeReads");
  const [shown, setShown] = useState<"keeping" | "chats" | null>(null);
  const hasServices = isOn("services");
  const services = hasServices ? serviceNames(submit) : "";
  // As on the server: like using a Vorlage.
  const mayChoose =
    hasServices &&
    access.hasRight("all:*", "submit:*") &&
    access.canCreateSteps(submit, role === "customer");
  const [isChoosing, setIsChoosing] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  // On a phone the content needs the room: only the overview shows it all.
  const isOverview = activeSubmitTab(usePathname()).tab === "overview";

  const { title, customer } = getSubmitTitle(submit, t);
  usePageTitle(submit ? title : "");
  const address = addressLine(
    getSubmitFormInputValueByUid(submit, "submit-form-textarea-address")
  );
  const badge = progressBadge(progress);

  return (
    <header className="mt-14 w-full shrink-0 bg-white">
      {/* Same width and left edge as the tabs and the content below. */}
      <div className="mx-auto w-full max-w-6xl px-4 pb-3 pt-1 sm:px-6">
        <nav aria-label={t("Sie sind hier")} className="text-sm">
          <ol className="flex items-center gap-1 text-gray-600">
            <li className="shrink-0">
              <Link
                href="/dashboard"
                className={`-ml-1 inline-flex min-h-[44px] items-center gap-0.5 rounded px-1 font-medium text-cyan-700 hover:text-cyan-900 hover:underline ${focusRing}`}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                {t("Alle Anfragen")}
              </Link>
            </li>
            {submit && (
              <li
                className="hidden min-w-0 items-center gap-1 sm:flex"
                aria-current="page"
              >
                <span aria-hidden="true">›</span>
                <span className="truncate">{title}</span>
              </li>
            )}
          </ol>
        </nav>

        {error ? (
          <p role="alert" className="pb-2 text-red-700">
            <SubmitLoadError error={error} />
          </p>
        ) : isLoading ? (
          <div className="animate-pulse py-1" role="status">
            <span className="sr-only">{t("Anfrage wird geladen…")}</span>
            <div className="mb-3 h-7 w-2/3 max-w-md rounded bg-gray-200" />
            <div className="h-4 w-1/2 max-w-sm rounded bg-gray-200" />
          </div>
        ) : (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {isRenaming ? (
                <SubmitTitleForm
                  submitId={id}
                  title={submit?.title ?? ""}
                  onClose={() => setIsRenaming(false)}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h1
                    className={`min-w-0 break-words font-bold text-gray-900 sm:text-2xl ${
                      isOverview
                        ? "text-2xl"
                        : "line-clamp-1 text-lg sm:line-clamp-none"
                    }`}
                  >
                    {title}
                  </h1>
                  {!isProgressLoading && (
                    <StatusBadge tone={badge.tone}>
                      <span className="sr-only">{t("Status:")} </span>
                      {t(badge.label)}
                    </StatusBadge>
                  )}
                  <HelpLink />
                </div>
              )}
              {(customer || address || services) && (
                <div
                  className={`mt-1 flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600 ${
                    isOverview ? "flex" : "hidden sm:flex"
                  }`}
                >
                  {customer && (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sr-only">{t("Kunde:")} </span>
                      <span className="min-w-0 break-words">{customer}</span>
                    </span>
                  )}
                  {services && (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sr-only">{t("Leistungen:")} </span>
                      <span className="min-w-0 break-words">{services}</span>
                    </span>
                  )}
                  {address && (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sr-only">{t("Adresse:")} </span>
                      <span className="min-w-0 break-words">{address}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="-mt-1.5 flex shrink-0 items-center gap-2">
              {setStepsListOpen && (
                <button
                  type="button"
                  aria-expanded={!!stepsListOpen}
                  onClick={() => setStepsListOpen(!stepsListOpen)}
                  className={buttonClasses("secondary", "md:hidden")}
                >
                  <List className="h-4 w-4" aria-hidden="true" />
                  {t(stepsListOpen ? "Schließen" : "Liste")}
                </button>
              )}
              {(mayRename || mayClose || mayKeep || mayChoose) &&
                !isRenaming && (
                  <Menu>
                    <MenuButton
                      className={buttonClasses("quiet", "max-sm:px-2.5")}
                    >
                      <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                      <span className="max-sm:sr-only">{t("Mehr")}</span>
                    </MenuButton>
                    <MenuItems
                      anchor="bottom end"
                      className="z-50 mt-1 w-64 rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
                    >
                      {mayRename && (
                        <MenuItem>
                          <button
                            type="button"
                            onClick={() => setIsRenaming(true)}
                            className={menuItemClasses}
                          >
                            {t("Titel ändern")}
                          </button>
                        </MenuItem>
                      )}
                      {mayChoose && (
                        <MenuItem>
                          <button
                            type="button"
                            onClick={() => setIsChoosing(true)}
                            className={menuItemClasses}
                          >
                            {t("Leistungen ändern")}
                          </button>
                        </MenuItem>
                      )}
                      <MenuItem>
                        <Link
                          href={`/dashboard/submits/${id}/angaben`}
                          className={menuItemClasses}
                        >
                          {t("Alle Angaben ansehen")}
                        </Link>
                      </MenuItem>
                      {mayClose && (
                        <MenuItem>
                          <Link
                            href={`/dashboard/submits/${id}/abschluss`}
                            className={menuItemClasses}
                          >
                            {t("Projekt abschließen")}
                          </Link>
                        </MenuItem>
                      )}
                      {mayKeep && (
                        <MenuItem>
                          <button
                            type="button"
                            onClick={() => setShown("keeping")}
                            className={menuItemClasses}
                          >
                            {t("Gespräche behalten")}
                          </button>
                        </MenuItem>
                      )}
                      {mayReadChats && (
                        <MenuItem>
                          <button
                            type="button"
                            onClick={() => setShown("chats")}
                            className={menuItemClasses}
                          >
                            {t("Gespräche mit dem Assistenten")}
                          </button>
                        </MenuItem>
                      )}
                    </MenuItems>
                  </Menu>
                )}
            </div>
          </div>
        )}

        {shown === "keeping" && (
          <SubmitKeepingWindow submitId={id} onClose={() => setShown(null)} />
        )}
        {shown === "chats" && (
          <OfficeChats submitId={id} onClose={() => setShown(null)} />
        )}
        {isChoosing && (
          <ProjectServicesDialog
            submitId={id}
            onClose={() => setIsChoosing(false)}
          />
        )}

        {submit?.isSample && (
          <div className="mt-3">
            <SampleNote submit={submit} />
          </div>
        )}

        {!error &&
          (isProgressLoading ? (
            <div className="mt-3 h-9 animate-pulse" aria-hidden="true">
              <div className="mb-2 h-4 w-48 rounded bg-gray-200" />
              <div className="h-2 rounded-full bg-gray-200" />
            </div>
          ) : (
            <div className={isOverview ? "mt-4" : "mt-2 sm:mt-3"}>
              <SubmitProgressBar progress={progress} compact={!isOverview} />
            </div>
          ))}
      </div>
    </header>
  );
};

export default SubmitSingle;
