"use client";

import {
  useCreateContactMutation,
  useGetContactsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/contacts";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { EMPTY_CONTACT } from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import type { ContactListEntry } from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { BookUser, Copy, Plus, Upload } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import {
  ActionButton,
  MoreMenu,
  QueryState,
  SelectField,
  TextField,
} from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { EmptyState } from "../shared/page/EmptyState";
import { focusRing } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";
import { ContactDuplicates } from "./ContactDuplicates";
import { ContactForm } from "./ContactForm";
import { ContactImport } from "./ContactImport";
import { TagList } from "./TagList";
import { useT } from "../shared/language/useT";

const Entry = ({ contact }: { contact: ContactListEntry }) => {
  const t = useT();
  return (
    <li>
      <Link
        href={`/dashboard/kontakte/${contact._id}`}
        className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-gray-50 ${focusRing}`}
      >
        <span className="min-w-0 break-words">
          <span className="font-semibold text-gray-900">{contact.name}</span>
          {contact.second && (
            <span className="text-gray-600"> · {contact.second}</span>
          )}
          <span className="block break-all text-sm text-gray-600">
            {[contact.email, contact.phone].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <TagList tags={contact.tags} />
          {t(
            contact.projects === 1
              ? "1 Anfrage"
              : `${contact.projects} Anfragen`
          )}
        </span>
      </Link>
    </li>
  );
};

const ContactList = ({
  onShow,
}: {
  onShow: (view: "new" | "import" | "duplicates") => void;
}) => {
  const t = useT();
  const { canManageContacts } = useAccess();
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [after, setAfter] = useState<string | undefined>();
  const q = useDeferredValue(search.trim());
  const query = useGetContactsQuery({ q, tag, after });
  const page = query.currentData?.data ?? query.data?.data;
  const pending = page?.pending ?? 0;

  useEffect(() => setAfter(undefined), [q, tag]);
  // Anfragen from before get their contacts bit by bit.
  const { refetch, isFetching, isError } = query;
  useEffect(() => {
    if (pending > 0 && !isFetching && !isError) void refetch();
  }, [pending, isFetching, isError, refetch]);

  if (!page) {
    return (
      <QueryState
        query={query}
        failed={t("Die Kontakte konnten nicht geladen werden.")}
      />
    );
  }
  const isFiltered = !!(q || tag);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <TextField
          label={t("Suchen")}
          type="search"
          placeholder={t("Name, Firma, Telefon, Ort")}
          className="w-full sm:w-72"
          value={search}
          onChange={setSearch}
        />
        {page.tags.length > 0 && (
          <SelectField
            label={t("Markierung")}
            empty={t("Alle")}
            className="w-full sm:w-56"
            options={Object.fromEntries(page.tags.map((name) => [name, name]))}
            value={tag}
            onChange={setTag}
          />
        )}
        {canManageContacts && (
          <div className="flex gap-2 sm:ml-auto">
            <ActionButton
              variant="primary"
              icon={Plus}
              onClick={() => onShow("new")}
            >
              {t("Neuer Kontakt")}
            </ActionButton>
            <MoreMenu
              about={t("den Kontakten")}
              actions={[
                {
                  label: t("Liste einlesen"),
                  icon: Upload,
                  onClick: () => onShow("import"),
                },
                {
                  label: t("Doppelte finden"),
                  icon: Copy,
                  onClick: () => onShow("duplicates"),
                },
              ]}
            />
          </div>
        )}
      </div>
      {pending > 0 && (
        <p role="status" className="mb-3 text-sm text-gray-600">
          {t(`Kontakte werden aus Ihren Anfragen geholt. Noch ${pending}.`)}
        </p>
      )}
      {page.contacts.length ? (
        <>
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white shadow-sm">
            {page.contacts.map((contact) => (
              <Entry key={contact._id} contact={contact} />
            ))}
          </ul>
          {page.next && (
            <ActionButton
              className="mt-3"
              isBusy={query.isFetching}
              onClick={() => setAfter(page.next ?? undefined)}
            >
              {t("Weitere anzeigen")}
            </ActionButton>
          )}
        </>
      ) : (
        <EmptyState
          icon={BookUser}
          title={t(isFiltered ? "Nichts gefunden" : "Noch keine Kontakte")}
        >
          {t(
            isFiltered
              ? "Versuchen Sie es mit einem Teil des Namens oder der Nummer."
              : "Jede neue Anfrage legt ihren Kontakt selbst an."
          )}
        </EmptyState>
      )}
    </div>
  );
};

const Contacts = () => {
  const [view, setView] = useState<"list" | "new" | "import" | "duplicates">(
    "list"
  );
  const [create] = useCreateContactMutation();
  const router = useRouter();
  const toList = () => setView("list");
  if (view === "new") {
    return (
      <ContactForm
        contact={EMPTY_CONTACT}
        save={async (contact) => {
          const answer = await create(contact);
          if ("error" in answer) return answer.error;
          router.push(`/dashboard/kontakte/${answer.data?.data._id}`);
        }}
        onClose={toList}
      />
    );
  }
  if (view === "import") return <ContactImport onClose={toList} />;
  if (view === "duplicates") return <ContactDuplicates onClose={toList} />;
  return <ContactList onShow={setView} />;
};

/** „Kontakte“: everybody the company works for. */
export const ContactsPage = () => {
  const t = useT();
  return (
    <PageShell
      title={t("Kontakte")}
      intro={t(
        "Kunden und Firmen mit allem, was es zu ihnen gibt. Gleiche E-Mail-Adresse heißt gleicher Kontakt."
      )}
    >
      <FeatureGate
        feature="contacts"
        allowed={(access) => access.canSeeContacts}
      >
        <Contacts />
      </FeatureGate>
    </PageShell>
  );
};

export default ContactsPage;
