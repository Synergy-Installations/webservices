"use client";

import {
  CalendarDays,
  ChevronRight,
  FileText,
  Mail,
  MessageSquare,
  Phone,
} from "lucide-react";
import type { ReactNode } from "react";
import type { CustomerView } from "@com.synergy/frontend-backend-dashboard/portal/customerView";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { AssistantSlot } from "../../assistant/AssistantProvider";
import { Card } from "../../shared/page/Card";
import { focusRing } from "../../shared/page/classes";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { periodLabel } from "../../submits/answers/readAnswers";
import { mailHref, telHref } from "../../submits/detail/contactLinks";
import { useT } from "../../shared/language/useT";

/** What both pages for customers have: CustomerStart and CustomerProgress. */

/**
 * What is needed and where we are, then the assistant, then the rest. With
 * room the assistant stands beside them. „Ansicht des Kunden“ shows none: it
 * would be the conversation of the office.
 */
export const CustomerColumns = ({
  first,
  isPreview,
  children,
}: {
  first: ReactNode;
  isPreview: boolean;
  children: ReactNode;
}) => (
  <div className="flex max-w-2xl flex-col gap-4 lg:grid lg:max-w-none lg:grid-cols-3 lg:items-start">
    <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-4">
      <div className="order-1 flex flex-col gap-4 empty:hidden">{first}</div>
      <div className="order-3 flex flex-col gap-4 empty:hidden">{children}</div>
    </div>
    {!isPreview && <AssistantSlot className="order-2" />}
  </div>
);

const rowClasses = `flex min-h-[48px] items-center gap-3 rounded-lg px-2 py-2 text-gray-900 hover:bg-gray-50 ${focusRing}`;

export const Row = ({ href, children }: { href: string; children: string }) => (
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

export const AppointmentCard = ({
  appointment,
}: {
  appointment: NonNullable<CustomerView["appointment"]> | null;
}) => {
  const t = useT();
  return (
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
  );
};

export const ContactCard = ({
  contact,
}: {
  contact: NonNullable<CustomerView["contact"]>;
}) => {
  const t = useT();
  const phone = contact.phone ? telHref(contact.phone) : null;
  const mail = contact.email ? mailHref(contact.email) : null;
  return (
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
  );
};

export const MessagesCard = ({
  messages,
  base,
}: {
  messages: NonNullable<CustomerView["messages"]>;
  /** Address of the project. */
  base: string;
}) => {
  const t = useT();
  return (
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
  );
};

export const DocumentsCard = ({
  documents,
  base,
}: {
  documents: NonNullable<CustomerView["documents"]>;
  base: string;
}) => {
  const t = useT();
  return (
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
  );
};
