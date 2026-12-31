"use client";

import {
  type ContactPageData,
  useForgetContactMutation,
  useGetContactPrivacyQuery,
  useGetContactQuery,
  useMergeContactsMutation,
  useSaveContactFieldsMutation,
  useSaveContactMutation,
} from "@com.synergy/frontend-backend-dashboard/api/contacts";
import {
  groupedFields,
  linkHref,
  valueText,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { personName } from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import { OFFER_STATUS } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { RELEASE_STATE_LABELS } from "@com.synergy/frontend-backend-dashboard/platform/release";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { FileDown, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { changedInputs, inputsOf } from "../builder/fields/fieldDraft";
import { FieldInput } from "../builder/fields/FieldInput";
import {
  ActionButton,
  CheckField,
  MoreMenu,
  ProblemText,
  Question,
  QueryState,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { FeatureGate } from "../platform/FeatureGate";
import { useDownload } from "../shared/files/useDownload";
import { Card } from "../shared/page/Card";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import { DetailList, type DetailRow } from "../shared/page/DetailList";
import { PageShell } from "../shared/page/PageShell";
import {
  addressLine,
  mailHref,
  mapsHref,
  telHref,
} from "../submits/detail/contactLinks";
import { ContactForm } from "./ContactForm";
import { TagList } from "./TagList";
import { useT } from "../shared/language/useT";

const dayOf = (at: Date | string) => formatDay(todayInVienna(new Date(at)));

const Outside = ({ href, text }: { href: string | null; text: string }) =>
  href ? (
    <a
      href={href}
      {...(href.startsWith("https:") && {
        target: "_blank",
        rel: "noreferrer",
      })}
      className={`inline-block break-all py-1 ${linkClasses}`}
    >
      {text}
    </a>
  ) : (
    <span className="break-words">{text}</span>
  );

const Lines = ({ children }: { children: React.ReactNode[] }) => (
  <ul className="space-y-1">
    {children.map((child, index) => (
      <li key={index}>{child}</li>
    ))}
  </ul>
);

const Facts = ({ contact }: { contact: ContactPageData["contact"] }) => {
  const t = useT();
  const rows: (DetailRow | false)[] = [
    !!(personName(contact) && contact.companyName) && {
      label: t(contact.kind === "company" ? "Person" : "Firma"),
      value:
        contact.kind === "company" ? personName(contact) : contact.companyName,
    },
    contact.emails.length > 0 && {
      label: "E-Mail",
      value: (
        <Lines>
          {contact.emails.map((email) => (
            <Outside key={email} href={mailHref(email)} text={email} />
          ))}
        </Lines>
      ),
    },
    contact.phones.length > 0 && {
      label: t("Telefon"),
      value: (
        <Lines>
          {contact.phones.map((phone) => (
            <Outside key={phone} href={telHref(phone)} text={phone} />
          ))}
        </Lines>
      ),
    },
    contact.addresses.length > 0 && {
      label: t(contact.addresses.length === 1 ? "Adresse" : "Adressen"),
      value: (
        <Lines>
          {contact.addresses.map(({ label, text }) => (
            <span key={text}>
              {label && <span className="text-gray-600">{label}: </span>}
              <Outside href={mapsHref(text)} text={addressLine(text)} />
            </span>
          ))}
        </Lines>
      ),
    },
    contact.people.length > 0 && {
      label: t("Ansprechpersonen"),
      value: (
        <Lines>
          {contact.people.map((person, index) => (
            <span key={index}>
              <span className="font-medium">{person.name}</span>
              {person.role && `, ${person.role}`}
              {person.phone && (
                <>
                  {" · "}
                  <Outside href={telHref(person.phone)} text={person.phone} />
                </>
              )}
              {person.email && (
                <>
                  {" · "}
                  <Outside href={mailHref(person.email)} text={person.email} />
                </>
              )}
            </span>
          ))}
        </Lines>
      ),
    },
    !!contact.note && { label: t("Notiz"), value: contact.note },
  ];
  const shown = rows.filter((row): row is DetailRow => !!row);
  return shown.length ? (
    <DetailList rows={shown} />
  ) : (
    <p className="text-sm text-gray-600">{t("Noch keine Angaben.")}</p>
  );
};

const OwnContactFields = ({ data }: { data: ContactPageData }) => {
  const t = useT();
  const { fields, values } = data.own;
  const [save, { isLoading }] = useSaveContactFieldsMutation();
  const [opened, setOpened] = useState<Record<string, unknown> | null>(null);
  const [inputs, setInputs] = useState<Record<string, unknown>>({});
  const [problem, setProblem] = useState<ReturnType<typeof problemOf> | null>(
    null
  );
  const open = fields.filter(({ mayChange }) => mayChange);
  const shown = fields.filter(
    (field) => field.mayChange || valueText(field, values[field.id])
  );
  if (!shown.length) return null;
  if (opened) {
    return (
      <Card title={t("Weitere Angaben")}>
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const answer = await save({
              id: data._id,
              values: changedInputs(opened, inputs),
            });
            if ("error" in answer) setProblem(problemOf(answer.error));
            else setOpened(null);
          }}
        >
          {open.map((field) => (
            <FieldInput
              key={field.id}
              field={field}
              value={inputs[field.id]}
              error={t(problem?.fields[field.id])}
              upload={null}
              onChange={(value) =>
                setInputs((before) => ({ ...before, [field.id]: value }))
              }
            />
          ))}
          <ProblemText>{t(problem?.message)}</ProblemText>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              disabled={isLoading}
              className={buttonClasses("primary")}
            >
              {t("Speichern")}
            </button>
            <ActionButton disabled={isLoading} onClick={() => setOpened(null)}>
              {t("Abbrechen")}
            </ActionButton>
          </div>
        </form>
      </Card>
    );
  }
  return (
    <>
      {groupedFields(shown, t).map(({ title, fields: group }, index) => (
        <Card
          key={title}
          title={title}
          action={
            index === 0 &&
            open.length > 0 && (
              <ActionButton
                variant="quiet"
                icon={Pencil}
                onClick={() => {
                  const start = inputsOf(open, values);
                  setProblem(null);
                  setInputs(start);
                  setOpened(start);
                }}
              >
                {t("Bearbeiten")}
              </ActionButton>
            )
          }
        >
          <DetailList
            rows={group.map((field) => {
              const text = valueText(field, values[field.id], t);
              return {
                key: field.id,
                label: field.label,
                value: text ? (
                  <Outside
                    href={field.type === "link" ? linkHref(text) : null}
                    text={text}
                  />
                ) : (
                  "–"
                ),
              };
            })}
          />
        </Card>
      ))}
    </>
  );
};

const Item = ({
  href,
  title,
  detail,
}: {
  href: string;
  title: string;
  detail: string;
}) => (
  <li className="flex min-h-[44px] flex-wrap items-baseline justify-between gap-x-4 py-2">
    <Link href={href} className={`min-w-0 break-words ${linkClasses}`}>
      {title}
    </Link>
    <span className="text-sm text-gray-600">{detail}</span>
  </li>
);

const Items = ({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: React.ReactNode[];
}) => (
  <Card title={title}>
    {children.length ? (
      <ul className="divide-y divide-gray-100">{children}</ul>
    ) : (
      <p className="text-sm text-gray-600">{empty}</p>
    )}
  </Card>
);

/** What is kept about the person: as a letter to them, or to be deleted. */
const Privacy = ({
  data,
  onClose,
}: {
  data: ContactPageData;
  onClose: () => void;
}) => {
  const t = useT();
  const query = useGetContactPrivacyQuery(data._id);
  const report = query.currentData?.data;
  const download = useDownload(
    "Die Auskunft konnte nicht erstellt werden. Bitte gleich noch einmal versuchen."
  );
  const [forget, { isLoading, data: done }] = useForgetContactMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [withProjects, setWithProjects] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();

  if (done) {
    const { deleted, kept } = done.data;
    return (
      <Card title={t("Gelöscht")} highlight>
        <p className="text-sm text-gray-900">
          {t(
            `Der Kontakt ist gelöscht${deleted > 0 ? (deleted === 1 ? ", dazu 1 Anfrage mit allem darin" : `, dazu ${deleted} Anfragen mit allem darin`) : ""}.`
          )}
        </p>
        {kept.length > 0 && (
          <>
            <p className="mt-3 text-sm text-gray-900">
              {t("Das ist geblieben:")}
            </p>
            <ul className="ml-5 mt-1 list-disc text-sm text-gray-900">
              {kept.map(({ title, reason }, index) => (
                <li key={index}>
                  {title}: <span className="text-gray-600">{t(reason)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-4">
          <ActionButton
            variant="primary"
            onClick={() => router.push("/dashboard/kontakte")}
          >
            {t("Zu den Kontakten")}
          </ActionButton>
        </div>
      </Card>
    );
  }
  if (!report) {
    return (
      <Card title={t("Datenschutz")}>
        <QueryState
          query={query}
          failed={t("Das konnte nicht geladen werden.")}
        />
      </Card>
    );
  }
  const keptCount = report.projects.filter(({ kept }) => kept).length;
  return (
    <Card
      title={t("Datenschutz")}
      action={
        <ActionButton variant="quiet" onClick={onClose}>
          {t("Schließen")}
        </ActionButton>
      }
    >
      <p className="max-w-prose text-sm text-gray-900">
        {t(
          report.counts.length
            ? `Gespeichert sind neben dem Kontakt: ${report.counts
                .map(({ label, count }) => `${count} × ${t(label)}`)
                .join(", ")}.`
            : "Außer dem Kontakt selbst ist nichts gespeichert."
        )}
      </p>
      <h3 className="mb-1 mt-4 text-sm font-semibold text-gray-900">
        {t("Wenn jemand wissen will, was Sie gespeichert haben")}
      </h3>
      <ActionButton
        icon={FileDown}
        isBusy={download.isBusy}
        onClick={() =>
          download.open(
            `/api/dashboard/contacts/${data._id}/privacy?format=pdf`,
            "Auskunft.pdf"
          )
        }
      >
        {t("Auskunft als PDF")}
      </ActionButton>
      <ProblemText className="mt-2">{t(download.problem)}</ProblemText>
      {data.mayDelete && (
        <>
          <h3 className="mb-1 mt-5 text-sm font-semibold text-gray-900">
            {t("Wenn jemand gelöscht werden will")}
          </h3>
          {report.projects.length > 0 && (
            <ul className="!mb-3 max-w-prose text-sm text-gray-900">
              {report.projects.map((project) => (
                <li key={project._id} className="py-1">
                  {project.title}, {project.day}:{" "}
                  <span className="text-gray-600">
                    {t(
                      project.kept
                        ? `bleibt. ${project.kept}.`
                        : "wird gelöscht"
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {report.hasAccount && (
            <p className="mb-3 max-w-prose text-sm text-gray-600">
              {t(
                "Die Person hat ein eigenes Konto. Das löscht sie selbst in ihrem Profil."
              )}
            </p>
          )}
          {isAsking ? (
            <Question
              confirm={t("Endgültig löschen")}
              variant="danger"
              isBusy={isLoading}
              onCancel={() => setIsAsking(false)}
              onConfirm={async () => {
                setProblem(null);
                const answer = await forget({ id: data._id, withProjects });
                if ("error" in answer) {
                  setProblem(problemOf(answer.error).message);
                }
              }}
            >
              <p>
                {t(
                  "Name, Adressen, Nummern und Notizen dieses Kontakts werden gelöscht. Das lässt sich nicht rückgängig machen."
                )}
              </p>
              {report.projects.length > keptCount && (
                <CheckField
                  label={t("Auch die Anfragen löschen")}
                  help={t("Mit Nachrichten, Dateien, Angeboten und Terminen.")}
                  checked={withProjects}
                  onChange={setWithProjects}
                />
              )}
              <ProblemText>{t(problem)}</ProblemText>
            </Question>
          ) : (
            <ActionButton
              variant="danger"
              icon={Trash2}
              onClick={() => setIsAsking(true)}
            >
              {t("Löschen")}
            </ActionButton>
          )}
        </>
      )}
    </Card>
  );
};

const Contact = ({ data }: { data: ContactPageData }) => {
  const t = useT();
  const [view, setView] = useState<"read" | "edit" | "privacy">("read");
  const [save] = useSaveContactMutation();
  const [merge, { isLoading: isMerging }] = useMergeContactsMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const project = (id: string, tab = "") =>
    `/dashboard/submits/${id}${tab}` as const;

  if (view === "edit") {
    return (
      <ContactForm
        contact={data.contact}
        save={async (contact) => {
          const answer = await save({ id: data._id, contact });
          return "error" in answer ? answer.error : null;
        }}
        onClose={() => setView("read")}
      />
    );
  }
  return (
    <div className="space-y-4">
      {view === "privacy" && (
        <Privacy data={data} onClose={() => setView("read")} />
      )}
      <Card
        title={t("Angaben")}
        action={
          data.mayChange && (
            <span className="flex items-center">
              <ActionButton
                variant="quiet"
                icon={Pencil}
                onClick={() => setView("edit")}
              >
                {t("Bearbeiten")}
              </ActionButton>
              <MoreMenu
                about={data.name}
                actions={[
                  {
                    label: t("Datenschutz: Auskunft und Löschen"),
                    onClick: () => setView("privacy"),
                  },
                ]}
              />
            </span>
          )
        }
      >
        {data.contact.tags.length > 0 && (
          <p className="mb-3 flex flex-wrap gap-2">
            <TagList tags={data.contact.tags} />
          </p>
        )}
        <Facts contact={data.contact} />
        {data.merges.map(({ contactId, name, at }) => (
          <div
            key={contactId}
            className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-gray-100 pt-2 text-sm text-gray-600"
          >
            <span>
              {t(
                `„${name}“ wurde am ${dayOf(at)} mit diesem Kontakt zusammengeführt.`
              )}
            </span>
            {data.mayChange && (
              <ActionButton
                variant="quiet"
                isBusy={isMerging}
                onClick={async () => {
                  setProblem(null);
                  const answer = await merge({
                    id: data._id,
                    undo: contactId,
                  });
                  if ("error" in answer) {
                    setProblem(problemOf(answer.error).message);
                  }
                }}
              >
                {t("Wieder trennen")}
              </ActionButton>
            )}
          </div>
        ))}
        <ProblemText className="mt-2">{t(problem)}</ProblemText>
      </Card>
      <OwnContactFields data={data} />
      <Items title={t("Anfragen")} empty={t("Noch keine Anfrage.")}>
        {data.projects.map((entry) => (
          <Item
            key={entry._id}
            href={project(entry._id)}
            title={entry.title}
            detail={[entry.step, dayOf(entry.createdAt)]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </Items>
      {data.offers && (
        <Items title={t("Angebote")} empty={t("Noch kein Angebot.")}>
          {data.offers.map((offer) => (
            <Item
              key={offer._id}
              href={project(offer.submitId, "/angebot")}
              title={[offer.number, offer.title].filter(Boolean).join(" · ")}
              detail={`${t(OFFER_STATUS[offer.status])} · ${formatCents(offer.grossCents)}`}
            />
          ))}
        </Items>
      )}
      {data.invoices && (
        <Items title={t("Rechnungen")} empty={t("Noch keine Rechnung.")}>
          {data.invoices.map((invoice) => (
            <Item
              key={invoice._id}
              href={project(invoice.submitId, "/abschluss")}
              title={invoice.name}
              detail={[
                t(RELEASE_STATE_LABELS[invoice.state]),
                invoice.issuedOn && formatDay(invoice.issuedOn),
                formatCents(invoice.grossCents),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ))}
        </Items>
      )}
      <Items title={t("Letzte Nachrichten")} empty={t("Noch keine Nachricht.")}>
        {data.messages.map((message) => (
          <li key={message._id} className="py-2">
            <Link
              href={project(
                message.submitId,
                message.stepId
                  ? `/steps/${message.stepId}`
                  : `/chats/${message.chatId}`
              )}
              className={linkClasses}
            >
              {message.from}, {dayOf(message.at)}
            </Link>
            <p className="line-clamp-3 break-words text-sm text-gray-900">
              {message.text}
            </p>
          </li>
        ))}
      </Items>
    </div>
  );
};

/** One contact with everything that belongs to it. */
export const ContactPage = ({ contactId }: { contactId: string }) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { canSeeContacts } = useAccess();
  const query = useGetContactQuery(contactId, {
    skip: !isOn("contacts") || !canSeeContacts,
  });
  const data = query.data?.data;
  return (
    <PageShell
      title={data?.name ?? t("Kontakt")}
      action={
        <Link href="/dashboard/kontakte" className={`py-2 ${linkClasses}`}>
          {t("Alle Kontakte")}
        </Link>
      }
    >
      <FeatureGate feature="contacts" allowed={canSeeContacts}>
        {data ? (
          <Contact key={data._id} data={data} />
        ) : (
          <QueryState
            query={query}
            failed={t(
              "Diesen Kontakt gibt es nicht, oder er konnte nicht geladen werden."
            )}
          />
        )}
      </FeatureGate>
    </PageShell>
  );
};

export default ContactPage;
