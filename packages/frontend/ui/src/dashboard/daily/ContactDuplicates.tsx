"use client";

import {
  type DuplicateView,
  useGetDuplicatesQuery,
  useKeepApartMutation,
  useMergeContactsMutation,
} from "@com.synergy/frontend-backend-dashboard/api/contacts";
import { DUPLICATE_REASONS } from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import { Check } from "lucide-react";
import { useId, useState } from "react";
import { ActionButton, ProblemText, QueryState } from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { useT } from "../shared/language/useT";

const Group = ({ group }: { group: DuplicateView }) => {
  const t = useT();
  const [keep, setKeep] = useState(group.contacts[0]._id);
  const [merge, merging] = useMergeContactsMutation();
  const [apart, parting] = useKeepApartMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const name = useId();
  const isBusy = merging.isLoading || parting.isLoading;
  const say = (answer: { error?: unknown }) =>
    setProblem(answer.error ? problemOf(answer.error).message : null);
  return (
    <Card title={t(DUPLICATE_REASONS[group.reason])}>
      <fieldset>
        <legend className="mb-1 text-sm text-gray-600">
          {t(
            "Welcher Kontakt soll bleiben? Die Angaben der anderen kommen dazu."
          )}
        </legend>
        {group.contacts.map((contact) => (
          <label
            key={contact._id}
            className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2.5 text-sm text-gray-900"
          >
            <input
              type="radio"
              name={name}
              checked={keep === contact._id}
              onChange={() => setKeep(contact._id)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-cyan-700"
            />
            <span className="min-w-0 break-words">
              <span className="font-semibold">{contact.name}</span>
              <span className="block text-gray-600">
                {[...contact.emails, ...contact.phones, ...contact.addresses]
                  .map((text) => text.replace(/\n/g, ", "))
                  .join(" · ")}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <ActionButton
          isBusy={merging.isLoading}
          disabled={isBusy}
          onClick={async () =>
            say(
              await merge({
                id: keep,
                others: group.contacts
                  .map(({ _id }) => _id)
                  .filter((id) => id !== keep),
              })
            )
          }
        >
          {t("Zusammenführen")}
        </ActionButton>
        <ActionButton
          variant="quiet"
          isBusy={parting.isLoading}
          disabled={isBusy}
          onClick={async () =>
            say(await apart(group.contacts.map(({ _id }) => _id)))
          }
        >
          {t("Das sind verschiedene")}
        </ActionButton>
      </div>
    </Card>
  );
};

/** Contacts that could be the same. Every merge can be taken back. */
export const ContactDuplicates = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const query = useGetDuplicatesQuery();
  const data = query.data?.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-prose text-sm text-gray-600">
          {t(
            "Zusammengeführte Kontakte lassen sich beim Kontakt wieder trennen."
          )}
        </p>
        <ActionButton variant="quiet" onClick={onClose}>
          {t("Zurück zu den Kontakten")}
        </ActionButton>
      </div>
      {!data ? (
        <QueryState
          query={query}
          failed={t("Die Kontakte konnten nicht verglichen werden.")}
        />
      ) : data.groups.length ? (
        data.groups.map((group) => (
          <Group
            key={group.contacts.map(({ _id }) => _id).join()}
            group={group}
          />
        ))
      ) : (
        <EmptyState icon={Check} title={t("Keine doppelten Kontakte")} />
      )}
    </div>
  );
};
