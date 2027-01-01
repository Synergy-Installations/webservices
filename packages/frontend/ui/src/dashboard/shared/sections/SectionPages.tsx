"use client";

import { Suspense, useEffect, useId, useState } from "react";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  Link,
  usePathname,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { buttonClasses, focusRing, inputClasses } from "../page/classes";
import { EmptyState } from "../page/EmptyState";
import { PageShell } from "../page/PageShell";
import { useViewer } from "../viewer";
import { Section, sectionAt, visibleSections } from "./section";
import { useT } from "../language/useT";

const Loading = () => {
  const t = useT();
  return (
    <p role="status" className="text-sm text-gray-600">
      {t("Wird geladen…")}
    </p>
  );
};

/**
 * A page of sections: the list at the left, on phones a choice at the top.
 * Belongs into the `layout.tsx` above the addresses, so that it stays while
 * people go from one section to the next: a section stays there once opened,
 * and nothing typed is lost.
 */
export const SectionPages = ({
  title,
  base,
  sections,
  action,
  nobody,
  children,
}: {
  title: string;
  /** Address of the page, e.g. /dashboard/einstellungen. */
  base: string;
  sections: readonly Section[];
  action?: React.ReactNode;
  /** Said to people who have none of the sections. */
  nobody: string;
  /** Pages below a section, see `isDeeper`. */
  children?: React.ReactNode;
}) => {
  const t = useT();
  const { viewer, isLoading: isPersonLoading } = useViewer();
  const { isOn, isLoading } = useFeatures();
  const path = usePathname();
  const visible = visibleSections(sections, viewer, isOn);
  const { section, isDeeper } = sectionAt(path, base, visible);
  const open = section?.key;
  const [visited, setVisited] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    setVisited((before) =>
      before.includes(open) ? before : [...before, open]
    );
  }, [open]);

  if (isPersonLoading || isLoading) {
    return (
      <PageShell title={title}>
        <Loading />
      </PageShell>
    );
  }
  if (!visible.length) {
    return (
      <PageShell title={title}>
        <EmptyState title={nobody} />
      </PageShell>
    );
  }
  return (
    <PageShell title={title} action={action}>
      <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        {visible.length > 1 && (
          <SectionNav
            title={title}
            base={base}
            sections={visible}
            open={open ?? null}
          />
        )}
        <div className="min-w-0 lg:col-start-2">
          {!section && (
            <EmptyState
              title={t("Diesen Bereich gibt es hier nicht.")}
              action={
                <Link href={base} className={buttonClasses()}>
                  {t(`Zu „${visible[0].name}“`)}
                </Link>
              }
            >
              {t("Vielleicht ist er ausgeschaltet.")}
            </EmptyState>
          )}
          {visible
            .filter(({ key }) => key === open || visited.includes(key))
            .map((entry) => (
              <SectionBody
                key={entry.key}
                section={entry}
                isHidden={entry.key !== open || isDeeper}
              />
            ))}
          {isDeeper && children}
        </div>
      </div>
    </PageShell>
  );
};

const SectionBody = ({
  section: { name, description, Content },
  isHidden,
}: {
  section: Section;
  isHidden: boolean;
}) => {
  const t = useT();
  const heading = useId();
  return (
    <section aria-labelledby={heading} hidden={isHidden}>
      <h2 id={heading} className="text-lg font-semibold text-gray-900">
        {t(name)}
      </h2>
      <p className="mb-4 mt-1 max-w-prose text-sm text-gray-600">
        {t(description)}
      </p>
      {Content ? (
        <Suspense fallback={<Loading />}>
          <Content />
        </Suspense>
      ) : (
        <EmptyState title={t("Daran wird noch gearbeitet.")} />
      )}
    </section>
  );
};

const SectionNav = ({
  title,
  base,
  sections,
  open,
}: {
  title: string;
  base: string;
  sections: readonly Section[];
  open: string | null;
}) => {
  const t = useT();
  const router = useRouter();
  return (
    <>
      <label
        data-tour="settings-list"
        className="mb-5 block text-sm font-medium text-gray-900 lg:hidden"
      >
        {t("Bereich")}
        <select
          value={open ?? ""}
          onChange={(event) => router.push(`${base}/${event.target.value}`)}
          className={`mt-1 font-normal ${inputClasses}`}
        >
          {!open && <option value="">{t("Bitte wählen")}</option>}
          {sections.map(({ key, name }) => (
            <option key={key} value={key}>
              {t(name)}
            </option>
          ))}
        </select>
      </label>
      <nav aria-label={title} className="hidden lg:block">
        <ul className="flex flex-col gap-1">
          {sections.map(({ key, name }) => (
            <li key={key}>
              <Link
                href={`${base}/${key}`}
                data-tour={`settings-${key}`}
                aria-current={key === open ? "page" : undefined}
                className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm ${focusRing} ${
                  key === open
                    ? "bg-white font-semibold text-cyan-800 shadow-sm ring-1 ring-gray-200"
                    : "text-gray-800 hover:bg-gray-100"
                }`}
              >
                {t(name)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
};

export default SectionPages;
