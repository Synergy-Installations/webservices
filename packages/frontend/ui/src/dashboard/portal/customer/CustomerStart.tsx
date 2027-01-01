"use client";

import { Check, Footprints, ListTodo } from "lucide-react";
import { useGetCustomerViewQuery } from "@com.synergy/frontend-backend-dashboard/api/customerProjects";
import type { CustomerView } from "@com.synergy/frontend-backend-dashboard/portal/customerView";
import { QueryState } from "../../offers/fields";
import { SharedExtraServices } from "../../orders/SharedExtraServices";
import { Card } from "../../shared/page/Card";
import { useT } from "../../shared/language/useT";
import {
  AppointmentCard,
  ContactCard,
  CustomerColumns,
  DocumentsCard,
  MessagesCard,
  Row,
} from "./parts";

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

  const first = (
    <>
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
    </>
  );

  return (
    <CustomerColumns first={first} isPreview={view.isPreview}>
      {appointment !== undefined && (
        <AppointmentCard appointment={appointment} />
      )}
      {contact && <ContactCard contact={contact} />}
      {messages && <MessagesCard messages={messages} base={base} />}
      {documents && <DocumentsCard documents={documents} base={base} />}
    </CustomerColumns>
  );
};

export default CustomerStart;
