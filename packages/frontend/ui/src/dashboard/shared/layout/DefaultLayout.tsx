"use client";
import {
  Link,
  usePathname,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { useEffect, useRef, useState } from "react";
import { ClerkLoading, SignedIn, SignOutButton } from "@clerk/nextjs";
import {
  useAccess,
  useGetMeQuery,
} from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { forgetCompany } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import { notePage } from "@com.synergy/frontend-backend-dashboard/platform/lastProblem";
import dynamic from "next/dynamic";
import {
  CompanyAccountNeeded,
  CompanyStateNotice,
  LostCompany,
  useLostCompany,
  useNeedsCompanyAccount,
} from "../../companies/CompanyNotice";
import { CompanySwitcher } from "../../companies/CompanySwitcher";
import { HeaderBrand, type HeaderCompany } from "../../companies/HeaderBrand";
import { SupportBanner } from "../../companies/SupportBanner";
import { useCompanyLook } from "../../companies/useCompanyLook";
import { useIsAtOperator } from "../../companies/useCompanyName";
import { useHasUnseenNews } from "../../daily/help/unseenNews";
import { useHelp } from "../../daily/help/useHelp";
import { NoticeBell } from "../../daily/NoticeBell";
import { SearchButton } from "../../daily/SearchButton";
import { MenuBar, MenuList } from "./MainMenu";
import { buttonClasses } from "../page/classes";
import { PERSONAL_SECTIONS } from "../../personal/sections";
import { visibleSections } from "../sections/section";
import { useViewer } from "../viewer";
import { NEW_SUBMIT_HREF } from "./menu";

const UserButton = dynamic(
  () => import("@clerk/nextjs").then((mod) => mod.UserButton),
  { ssr: false }
);

/* eslint-disable-next-line */
export interface DefaultLayoutProps {
  children: React.ReactNode;
  /** The company of the address, for the time until `me` is there. */
  company?: HeaderCompany | null;
}

export const DefaultLayout = (props: DefaultLayoutProps) => {
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [userNavOpen, setUserNavOpen] = useState<boolean>(false);

  // Role comes from MongoDB (/api/dashboard/me), not from Clerk metadata.
  const { isAdmin, hasRight, hasFailed, isFetching } = useAccess();
  const isAtOperator = useIsAtOperator();
  // Who may enter Anfragen gets the form of the dashboard, not the public
  // questionnaire for customers. That one leads to SYNERGIE, never to another
  // company.
  const newSubmitHref = hasRight("all:*", "submit:*")
    ? NEW_SUBMIT_HREF
    : isAtOperator
      ? "/contact-us-funnel"
      : null;
  const { isOn } = useFeatures();
  const { viewer } = useViewer();
  const hasOwnSettings =
    visibleSections(PERSONAL_SECTIONS, viewer, isOn).length > 0;
  const { hasTopics, canAsk, hasNews } = useHelp();
  const hasUnseenNews = useHasUnseenNews();
  // For „Hilfe“: where the person was before they ask.
  const path = usePathname();
  useEffect(() => notePage(path), [path]);
  const hasLostCompany = useLostCompany();
  const needsCompanyAccount = useNeedsCompanyAccount();
  const here = useGetMeQuery().data?.data;
  const isHelping = !!here?.support;
  useCompanyLook(here?.look);

  const mobileNavTrigger = useRef<HTMLButtonElement>(null);
  const mobileNav = useRef<HTMLDivElement>(null);

  const userNavTrigger = useRef<HTMLButtonElement>(null);
  const userNav = useRef<HTMLDivElement>(null);

  // close the mobile menu on click outside
  useEffect(() => {
    const clickHandler = ({ target }: { target: EventTarget | null }): void => {
      if (
        !mobileNav.current ||
        !mobileNavTrigger.current ||
        !userNav.current ||
        !userNavTrigger.current
      )
        return;
      if (
        (!mobileNavOpen && !userNavOpen) ||
        mobileNav.current.contains(target as Node) ||
        mobileNavTrigger.current.contains(target as Node) ||
        userNav.current.contains(target as Node) ||
        userNavTrigger.current.contains(target as Node)
      )
        return;
      setMobileNavOpen(false);
      setUserNavOpen(false);
    };

    document.addEventListener("click", clickHandler);
    return () => document.removeEventListener("click", clickHandler);
  });

  // close the mobile menu if the esc key is pressed
  useEffect(() => {
    const keyHandler = ({ keyCode }: { keyCode: number }): void => {
      if ((!mobileNavOpen && !userNavOpen) || keyCode !== 27) return;
      setMobileNavOpen(false);
    };
    document.addEventListener("keydown", keyHandler);
    return () => document.removeEventListener("keydown", keyHandler);
  });

  if (hasLostCompany) return <LostCompany />;
  if (needsCompanyAccount) return <CompanyAccountNeeded />;
  return (
    <div
      className={`w-full h-full ${isHelping ? "[--notice-height:4rem] sm:[--notice-height:2.75rem]" : ""}`}
    >
      <nav className="fixed top-0 z-50 w-full bg-white border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700">
        <div className="px-3 lg:px-5 lg:pl-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center justify-start rtl:justify-end py-2">
              {/* <button
                data-drawer-target="logo-sidebar"
                data-drawer-toggle="logo-sidebar"
                aria-controls="logo-sidebar"
                type="button"
                className="inline-flex items-center p-2 text-sm text-gray-500 rounded-lg sm:hidden hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-200 dark:text-gray-400 dark:hover:bg-gray-700 dark:focus:ring-gray-600"
              >
                <span className="sr-only">Open sidebar</span>
              </button> */}
              <button
                ref={mobileNavTrigger}
                className={`group inline-flex h-8 w-8 items-center justify-center lg:hidden bg-transparent text-center text-gray-800 transition ${mobileNavOpen && "active"}`}
                aria-controls="mobile-nav"
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen(!mobileNavOpen)}
              >
                <span className="sr-only">Menu</span>
                <svg
                  className="pointer-events-none fill-current"
                  width={16}
                  height={16}
                  viewBox="0 0 16 16"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <rect
                    className="origin-center transition-all duration-300 ease-[cubic-bezier(.5,.85,.25,1.1)] -translate-y-[5px] translate-x-[7px] group-[[aria-expanded=true]]:rotate-[315deg] group-[[aria-expanded=true]]:translate-y-0 group-[[aria-expanded=true]]:translate-x-0"
                    y="7"
                    x={mobileNavOpen ? "-0" : "-7"}
                    width="16"
                    height="2"
                    rx="1"
                  ></rect>
                  <rect
                    className="origin-center transition-all duration-300 ease-[cubic-bezier(.5,.85,.25,1.8)] group-[[aria-expanded=true]]:rotate-45"
                    y="7"
                    width="16"
                    height="2"
                    rx="1"
                  ></rect>
                  <rect
                    className="origin-center transition-all duration-300 ease-[cubic-bezier(.5,.85,.25,1.1)] translate-y-[5px] group-[[aria-expanded=true]]:rotate-[135deg] group-[[aria-expanded=true]]:translate-y-0"
                    y="7"
                    width="9"
                    height="2"
                    rx="1"
                  ></rect>
                </svg>
              </button>
              <Link
                href={"/dashboard"}
                className="flex gap-1 font-semibold cursor-pointer"
              >
                <HeaderBrand byAddress={props.company} />
              </Link>
            </div>
            <div className="hidden lg:block">
              <MenuBar />
            </div>
            <div className="flex min-w-0 items-center py-2">
              <SearchButton />
              <NoticeBell />
              <CompanySwitcher className="ms-3 max-w-[10rem] sm:max-w-[14rem] lg:max-w-[9rem] xl:max-w-[14rem]" />
              <div className="flex items-center ms-3">
                <div className="flex items-center gap-2">
                  <button
                    ref={userNavTrigger}
                    type="button"
                    className="relative flex text-sm w-max focus:ring-4 focus:ring-gray-300 dark:focus:ring-gray-600"
                    aria-expanded="false"
                    data-dropdown-toggle="dropdown-user"
                    onClick={() => setUserNavOpen(!userNavOpen)}
                  >
                    <span className="sr-only">Open user menu</span>
                    {hasUnseenNews && (
                      <span className="absolute -top-1 end-0.5 h-2 w-2 rounded-full bg-cyan-700">
                        <span className="sr-only">Es gibt Neuigkeiten</span>
                      </span>
                    )}
                    <svg
                      className="w-4 h-4 me-2 text-gray-500 dark:text-gray-400"
                      aria-hidden="true"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="currentColor"
                      viewBox="0 0 18 18"
                    >
                      <path d="M6.143 0H1.857A1.857 1.857 0 0 0 0 1.857v4.286C0 7.169.831 8 1.857 8h4.286A1.857 1.857 0 0 0 8 6.143V1.857A1.857 1.857 0 0 0 6.143 0Zm10 0h-4.286A1.857 1.857 0 0 0 10 1.857v4.286C10 7.169 10.831 8 11.857 8h4.286A1.857 1.857 0 0 0 18 6.143V1.857A1.857 1.857 0 0 0 16.143 0Zm-10 10H1.857A1.857 1.857 0 0 0 0 11.857v4.286C0 17.169.831 18 1.857 18h4.286A1.857 1.857 0 0 0 8 16.143v-4.286A1.857 1.857 0 0 0 6.143 10Zm10 0h-4.286A1.857 1.857 0 0 0 10 11.857v4.286c0 1.026.831 1.857 1.857 1.857h4.286A1.857 1.857 0 0 0 18 16.143v-4.286A1.857 1.857 0 0 0 16.143 10Z" />
                    </svg>
                  </button>
                  <UserButton
                    appearance={{
                      elements: {
                        userButtonAvatarBox: "!w-8 !h-8",
                      },
                    }}
                    fallback={
                      <div className="animate-pulse flex items-center gap-2">
                        <div className="w-8 h-8 bg-gray-300 rounded-full dark:bg-gray-600"></div>
                      </div>
                    }
                  />
                </div>
                <div
                  ref={userNav}
                  className={`z-50 absolute right-4 top-10 ${userNavOpen ? "block" : "hidden"} my-4 text-base list-none bg-white divide-y divide-gray-100 rounded-xl border border-gray-200 shadow-sm dark:bg-gray-700 dark:divide-gray-600`}
                  id="dropdown-user"
                >
                  <div className="px-4 py-3" role="none">
                    <p
                      className="text-sm text-gray-900 dark:text-white"
                      role="none"
                    >
                      Willkommen zurück!
                    </p>
                    <p
                      className="text-sm font-medium text-gray-900 truncate dark:text-gray-300"
                      role="none"
                    >
                      {/* email address */}
                    </p>
                  </div>
                  <ul className="py-1" role="none">
                    <li>
                      <Link
                        href="/dashboard"
                        className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                        role="menuitem"
                      >
                        Dashboard
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/dashboard"
                        className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                        role="menuitem"
                      >
                        Alle Anfragen
                      </Link>
                    </li>
                    {newSubmitHref && (
                      <li>
                        <Link
                          href={newSubmitHref}
                          onClick={() => setUserNavOpen(false)}
                          className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                          role="menuitem"
                        >
                          Neue Anfrage
                        </Link>
                      </li>
                    )}
                    {isAdmin && isOn("pvConfigurator") && (
                      <li>
                        <Link
                          href="/dashboard/pv-preise"
                          className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                          role="menuitem"
                        >
                          Preise im PV-Konfigurator
                        </Link>
                      </li>
                    )}
                    {hasOwnSettings && (
                      <li>
                        <Link
                          href="/dashboard/ich"
                          onClick={() => setUserNavOpen(false)}
                          className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                          role="menuitem"
                        >
                          Persönliche Einstellungen
                        </Link>
                      </li>
                    )}
                    {(hasTopics || canAsk) && (
                      <li>
                        <Link
                          href="/dashboard/hilfe"
                          onClick={() => setUserNavOpen(false)}
                          className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                          role="menuitem"
                        >
                          Hilfe
                        </Link>
                      </li>
                    )}
                    {hasNews && (
                      <li>
                        <Link
                          href="/dashboard/hilfe/neues"
                          onClick={() => setUserNavOpen(false)}
                          className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                          role="menuitem"
                        >
                          Was ist neu
                          {hasUnseenNews && (
                            <span className="ms-2 rounded-full bg-cyan-700 px-2 py-0.5 text-xs font-semibold text-white">
                              Neu
                            </span>
                          )}
                        </Link>
                      </li>
                    )}
                    <li>
                      <SignOutButton>
                        <button
                          // The next person in this browser may belong to others.
                          onClick={forgetCompany}
                          className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
                          role="menuitem"
                        >
                          Abmelden
                        </button>
                      </SignOutButton>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
        {here && <SupportBanner me={here} />}
      </nav>

      <aside
        id="logo-sidebar"
        ref={mobileNav}
        className={`fixed top-0 left-0 z-40 w-64 h-screen pt-[calc(5rem+var(--notice-height,0px))] transition-transform ${mobileNavOpen ? "lg:-translate-x-full" : "-translate-x-full"} bg-white border-r border-gray-200 dark:bg-gray-800 dark:border-gray-700`}
        aria-label="Sidebar"
      >
        <div className="h-full px-3 pb-4 overflow-y-auto bg-white dark:bg-gray-800">
          <MenuList onSelect={() => setMobileNavOpen(false)} />
        </div>
      </aside>

      {/* <div className="p-4 sm:pl-[272px] mt-14"> */}
      <div className={isHelping ? "pt-[var(--notice-height)]" : "contents"}>
        {props.children}
      </div>
      <CompanyStateNotice />
      {hasFailed && !isFetching && (
        <div
          role="alert"
          className="fixed inset-x-0 bottom-0 z-50 flex flex-wrap items-center justify-center gap-3 border-t border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          Es konnte nicht alles geladen werden, darum fehlen Knöpfe.
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={buttonClasses("secondary")}
          >
            Bitte neu laden
          </button>
        </div>
      )}
      {/* </div> */}
    </div>
  );
};

export default DefaultLayout;
