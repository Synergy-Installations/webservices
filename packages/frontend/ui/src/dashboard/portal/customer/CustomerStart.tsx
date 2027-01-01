"use client";

import {
  CalendarDays,
  Check,
  ChevronRight,
  FileText,
  Footprints,
  ListTodo,
  Mail,
  MessageSquare,
  Phone,
} from "lucide-react";
import { useGetCustomerViewQuery } from "@com.synergy/frontend-backend-dashboard/api/customerProjects";
import type { CustomerView } from "@com.synergy/frontend-backend-dashboard/portal/customerView";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { QueryState } from "../../offers/fields";
import { SharedExtraServices } from "../../orders/SharedExtraServices";
import { Card } from "../../shared/page/Card";
import { focusRing } from "../../shared/page/classes";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { periodLabel } from "../../submits/answers/readAnswers";
import { mailHref, telHref } from "../../submits/detail/contactLinks";
import { useT } from "../../shared/language/useT";

const rowClasses = `flex min-h-[48px] items-center gap-3 rounded-lg px-2 py-2 text-gray-900 hover:bg-gray-50 ${focusRing}`;

const Row = ({ href, children }: { href: string; children: string }) => (
  <li>
    <Link href={href} className={rowClasses}>
      <span className="min-w-0 flex-1 break-words">{children}</span>
      <ChevronRight
        className="h-5 w-5 shrink-0 text-gray-400"
        aria-hidden="true"
      />
    </Link>
  </li>
);

/** The five parts of the work, and which one it is in. */
const Phases = ({
  phase,
  phases,
  isDone,
}: Omit<NonNullable<CustomerView["state"]>, "title" | "text">) => {
  const t = useT();
  return phase === null ? null : (
    <ol className="mt-4 flex gap-1.5 sm:gap-2">
      {phases.map((name, index) => {
        const isOver = isDone || index < phase;
        const isNow = !isDone && index === phase;
        return (
          <li
            key={name}
            aria-current={isNow ? "step" : undefined}
            className="min-w-0 flex-1 text-xs sm:text-sm"
          >
            <span
              aria-hidden
              className={`mb-1 block h-2 rounded-full ${
                isOver
                  ? "bg-green-600"
                  : isNow
                    ? "bg-synergy-light-blue"
                    : "bg-gray-200"
              }`}
            />
            <span
              className={`flex items-center gap-1 ${
                isNow ? "font-semibold text-gray-900" : "text-gray-600"
              }`}
            >
              {isOver && (
                <Check
                  className="h-3.5 w-3.5 shrink-0"
                  aria-label={t("Erledigt:")}
                />
              )}
              <span className="truncate">{t(name)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
};

/**
 * The first page of a project for its customer, for the phone first. What
 * the company switched off does not arrive here.
 */
export const CustomerStart = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const query = useGetCustomerViewQuery(submitId, {
    refetchOnMountOrArgChange: true,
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
  const { state, next, needs, appointment, contact, documents, messages } =
    view;
  const base = `/dashboard/submits/${submitId}`;
  const phone = contact?.phone ? telHref(contact.phone) : null;
  const mail = contact?.email ? mailHref(contact.email) : null;

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      {(state || next) && (
        <Card
          title={t(state ? "Hier stehen wir" : "Als Nächstes")}
          icon={Footprints}
          highlight
        >
          {state && (
            <>
              <p className="text-xl font-bold text-gray-900">
                {t(state.title || "Wir sehen uns Ihre Anfrage an.")}
              </p>
              {state.services && (
                <p className="text-sm text-gray-600">
                  {state.services.join(", ")}
                </p>
              )}
              {state.text && (
                <p className="mt-1 text-gray-700">{t(state.text)}</p>
              )}
              <Phases
                phase={state.phase}
                phases={state.phases}
                isDone={state.isDone}
              />
            </>
          )}
          {next && (
            <p className={`text-gray-700 ${state ? "mt-4" : ""}`}>
              {state && t("Danach kommt: ")}
              <span className="font-medium text-gray-900">{t(next)}</span>
            </p>
          )}
        </Card>
      )}
      {needs && (
        <Card title={t("Das brauchen wir von Ihnen")} icon={ListTodo}>
          {needs.length ? (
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
          ) : (
            <p className="text-gray-700">
              {t("Im Moment nichts. Wir melden uns, wenn wir etwas brauchen.")}
            </p>
          )}
        </Card>
      )}
      {needs?.some(({ kind }) => kind === "extra") && !view.isPreview && (
        <SharedExtraServices submitId={submitId} />
      )}
      {appointment !== undefined && (
        <Card title={t("Nächster Termin")} icon={CalendarDays}>
          {appointment ? (
            <>
              <p className="text-lg font-semibold text-gray-900">
                {t(periodLabel(appointment.from, appointment.to))}
              </p>
              {appointment.isReserved && (
                <StatusBadge tone="warning">{t("Vorgemerkt")}</StatusBadge>
              )}
            </>
          ) : (
            <p className="text-gray-700">{t("Noch kein Termin geplant.")}</p>
          )}
        </Card>
      )}
      {contact && (
        <Card title={t("Ihre Ansprechperson")} icon={Phone}>
          <p className="font-semibold text-gray-900">
            {contact.person || contact.company}
          </p>
          {contact.person && (
            <p className="text-sm text-gray-600">{contact.company}</p>
          )}
          <div className="-mx-2 mt-1">
            {phone && (
              <a href={phone} className={rowClasses}>
                <Phone
                  className="h-5 w-5 text-gray-500"
                  aria-label={t("Anrufen:")}
                />
                {contact.phone}
              </a>
            )}
            {mail && (
              <a href={mail} className={rowClasses}>
                <Mail
                  className="h-5 w-5 shrink-0 text-gray-500"
                  aria-label={t("E-Mail schreiben:")}
                />
                <span className="min-w-0 break-words">{contact.email}</span>
              </a>
            )}
          </div>
        </Card>
      )}
      {messages && (
        <Card title={t("Nachrichten")} icon={MessageSquare}>
          {messages.length ? (
            <ul className="-mx-2">
              {messages.map(({ id, title }) => (
                <Row key={id} href={`${base}/chat/${id}`}>
                  {t(title)}
                </Row>
              ))}
            </ul>
          ) : (
            <p className="text-gray-700">{t("Noch keine Nachrichten.")}</p>
          )}
        </Card>
      )}
      {documents && (
        <Card title={t("Unterlagen")} icon={FileText}>
          {documents.length ? (
            <ul className="-mx-2">
              {documents.map(({ id, title }) => (
                <Row key={id} href={`${base}/vaults/${id}/assets`}>
                  {t(title)}
                </Row>
              ))}
            </ul>
          ) : (
            <p className="text-gray-700">{t("Noch keine Unterlagen.")}</p>
          )}
        </Card>
      )}
    </div>
  );
};

export default CustomerStart;
