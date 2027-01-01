"use client";

import { Bell, Check, ChevronRight, Footprints, History } from "lucide-react";
import { useState } from "react";
import { useGetCustomerProgressQuery } from "@com.synergy/frontend-backend-dashboard/api/requests";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import type {
  ProgressLine,
  ProgressNews,
  ProgressStage,
} from "@com.synergy/frontend-backend-dashboard/portal/customerProgress";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, QueryState } from "../../offers/fields";
import { SharedExtraServices } from "../../orders/SharedExtraServices";
import { AskedRequests } from "../../requests/AskedRequests";
import { Card } from "../../shared/page/Card";
import { focusRing, linkClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";
import {
  AppointmentCard,
  ContactCard,
  CustomerColumns,
  DocumentsCard,
  MessagesCard,
  Row,
} from "./parts";

const dayText = ({ state, day }: ProgressStage, t: Translate): string => {
  if (!day) return state === "now" ? t("läuft gerade") : "";
  const date = formatDay(day);
  return t(
    state === "done"
      ? `fertig am ${date}`
      : state === "now"
        ? `seit ${date}`
        : `ab ${date}`
  );
};

/** One below the other, with the days: done, running, to come. */
const Stages = ({ stages }: { stages: readonly ProgressStage[] }) => {
  const t = useT();
  return (
    <ol>
      {stages.map((stage, index) => {
        const { name, state } = stage;
        const isLast = index === stages.length - 1;
        return (
          <li
            key={name}
            aria-current={state === "now" ? "step" : undefined}
            className="relative flex gap-3 pb-4 last:pb-0"
          >
            {!isLast && (
              <span
                aria-hidden
                className={`absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5 ${
                  state === "done" ? "bg-green-600" : "bg-gray-200"
                }`}
              />
            )}
            <span
              aria-hidden
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                state === "done"
                  ? "bg-green-600 text-white"
                  : state === "now"
                    ? "border-4 border-synergy-light-blue bg-white"
                    : "border-2 border-gray-300 bg-white"
              }`}
            >
              {state === "done" && <Check className="h-4 w-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={`block ${
                  state === "now"
                    ? "font-semibold text-gray-900"
                    : state === "done"
                      ? "text-gray-900"
                      : "text-gray-600"
                }`}
              >
                {t(name)}
                {state === "done" && (
                  <span className="sr-only"> {t("(erledigt)")}</span>
                )}
              </span>
              <span className="block text-sm text-gray-600">
                {dayText(stage, t)}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
};

/** One line for each service: a bar, and where it is. Opens for the days. */
const Services = ({ lines }: { lines: readonly ProgressLine[] }) => {
  const t = useT();
  return (
    <ul className="divide-y divide-gray-100">
      {lines.map(({ service, stages }) => {
        const now =
          stages.find(({ state }) => state === "now") ??
          stages.find(({ state }) => state === "next");
        return (
          <li key={service}>
            <details>
              <summary
                className={`block min-h-[56px] cursor-pointer rounded-lg py-3 ${focusRing}`}
              >
                <span className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 break-words font-medium text-gray-900">
                    {service}
                  </span>
                  <span className="text-sm text-gray-700">
                    {t(now?.name ?? "Fertig")}
                  </span>
                </span>
                <span aria-hidden className="mt-2 flex gap-1.5">
                  {stages.map(({ name, state }) => (
                    <span
                      key={name}
                      className={`h-2 flex-1 rounded-full ${
                        state === "done"
                          ? "bg-green-600"
                          : state === "now"
                            ? "bg-synergy-light-blue"
                            : "bg-gray-200"
                      }`}
                    />
                  ))}
                </span>
              </summary>
              <div className="pb-4 pt-1">
                <Stages stages={stages} />
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
};

const NEWS_SHOWN = 4;

const News = ({
  news,
  base,
}: {
  news: readonly ProgressNews[];
  base: string;
}) => {
  const t = useT();
  const [showsAll, setShowsAll] = useState(false);
  return (
    <Card title={t("Was zuletzt passiert ist")} icon={History}>
      <ul className="-mx-2">
        {(showsAll ? news : news.slice(0, NEWS_SHOWN)).map(
          ({ day, text, path }, index) => {
            const content = (
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-sm text-gray-600">
                  {formatDay(day)}
                </span>
                <span className="block text-gray-900">{t(text)}</span>
              </span>
            );
            return (
              <li key={index}>
                {path ? (
                  <Link
                    href={`${base}/${path}`}
                    className={`flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50 ${focusRing}`}
                  >
                    {content}
                    <ChevronRight
                      className="h-5 w-5 shrink-0 text-gray-400"
                      aria-hidden="true"
                    />
                  </Link>
                ) : (
                  <span className="flex px-2 py-1.5">{content}</span>
                )}
              </li>
            );
          }
        )}
      </ul>
      {news.length > NEWS_SHOWN && !showsAll && (
        <ActionButton
          variant="flush"
          className="mt-1"
          onClick={() => setShowsAll(true)}
        >
          {t("Alles anzeigen")}
        </ActionButton>
      )}
    </Card>
  );
};

/**
 * „Neue Projektseite für Kunden“: what we need, where we are, what happened
 * and when it goes on. For the phone first.
 */
export const CustomerProgressPage = ({
  submitId,
  isPreview,
}: {
  submitId: string;
  isPreview: boolean;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const query = useGetCustomerProgressQuery(submitId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const view = query.data?.data;
  if (!view) {
    return (
      <QueryState
        query={query}
        failed={t("Die Seite konnte nicht geladen werden.")}
      />
    );
  }
  const { lines, needs, news, appointment, contact, documents, messages } =
    view;
  const base = `/dashboard/submits/${submitId}`;
  const waiting = needs?.length ? (
    <ul className="-mx-2">
      {needs.map((need, index) =>
        need.path ? (
          <Row key={index} href={`${base}/${need.path}`}>
            {t(need.text)}
          </Row>
        ) : (
          <li key={index} className="px-2 py-2 text-gray-900">
            {t(need.text)}
          </li>
        )
      )}
    </ul>
  ) : null;

  const first = (
    <>
      {isOn("customerRequests") ? (
        <AskedRequests submitId={submitId} isPreview={isPreview}>
          {waiting}
        </AskedRequests>
      ) : (
        waiting && (
          <Card title={t("Das brauchen wir von Ihnen")} highlight>
            {waiting}
          </Card>
        )
      )}
      {needs?.some(({ kind }) => kind === "extra") && !isPreview && (
        <SharedExtraServices submitId={submitId} />
      )}
      <Card title={t("So weit sind wir")} icon={Footprints}>
        {view.now && <p className="mb-4 text-gray-900">{t(view.now)}</p>}
        {lines.length > 1 ? (
          <Services lines={lines} />
        ) : (
          lines[0] && <Stages stages={lines[0].stages} />
        )}
      </Card>
    </>
  );

  return (
    <CustomerColumns first={first} isPreview={isPreview}>
      {news && news.length > 0 && <News news={news} base={base} />}
      {appointment !== undefined && (
        <AppointmentCard appointment={appointment} />
      )}
      {contact && <ContactCard contact={contact} />}
      {messages && <MessagesCard messages={messages} base={base} />}
      {documents && <DocumentsCard documents={documents} base={base} />}
      {view.hasUpdates && !isPreview && (
        <p>
          <Link
            href="/dashboard/ich/mitteilungen"
            className={`inline-flex min-h-[44px] items-center gap-2 text-sm ${linkClasses}`}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {t("Worüber wir Sie informieren")}
          </Link>
        </p>
      )}
    </CustomerColumns>
  );
};

export default CustomerProgressPage;
