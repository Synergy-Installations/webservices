"use client";

import {
  CONTACT_KINDS,
  CONTACT_LIMITS,
  type ContactData,
} from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { ActionButton, Choice, ProblemText, TextField } from "../offers/fields";
import { type Problem, problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";

/** Lists have an empty line to type in; it is left out when saving. */
const withLine = <T,>(entries: readonly T[], empty: T): T[] =>
  entries.length ? [...entries] : [empty];

const RemoveButton = ({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) => (
  <button type="button" onClick={onClick} className={buttonClasses("quiet")}>
    <X className="h-4 w-4" aria-hidden="true" />
    <span className="sr-only">{label}</span>
  </button>
);

const AddButton = ({
  children,
  onClick,
}: {
  children: string;
  onClick: () => void;
}) => (
  <ActionButton variant="quiet" icon={Plus} onClick={onClick}>
    {children}
  </ActionButton>
);

const EMPTY_PERSON = { name: "", role: "", email: "", phone: "" };
const EMPTY_ADDRESS = { label: "", text: "" };

/** Name, address, numbers and note of a contact. */
export const ContactForm = ({
  contact,
  save,
  onClose,
}: {
  contact: ContactData;
  /** The error of the request, or nothing. */
  save: (contact: ContactData) => Promise<unknown>;
  onClose: () => void;
}) => {
  const [typed, setTyped] = useState(() => ({
    ...contact,
    emails: withLine(contact.emails, ""),
    phones: withLine(contact.phones, ""),
    addresses: withLine(contact.addresses, EMPTY_ADDRESS),
    people: contact.people,
  }));
  const [tags, setTags] = useState(contact.tags.join(", "));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const errors = problem?.fields ?? {};
  const isCompany = typed.kind === "company";

  const set = (change: Partial<typeof typed>) =>
    setTyped((before) => ({ ...before, ...change }));
  const change = <K extends "emails" | "phones" | "addresses" | "people">(
    key: K,
    index: number,
    value: ContactData[K][number]
  ) =>
    set({
      [key]: (typed[key] as ContactData[K][number][]).map((entry, at) =>
        at === index ? value : entry
      ),
    } as Partial<typeof typed>);
  const remove = (
    key: "emails" | "phones" | "addresses" | "people",
    index: number
  ) =>
    set({
      [key]: (typed[key] as unknown[]).filter((_, at) => at !== index),
    } as Partial<typeof typed>);

  return (
    <form
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        setIsBusy(true);
        const error = await save({ ...typed, tags: tags.split(",") });
        setIsBusy(false);
        if (error) setProblem(problemOf(error));
        else onClose();
      }}
    >
      <Card title="Kontakt">
        <div className="space-y-4">
          <Choice
            label="Person oder Firma"
            options={CONTACT_KINDS}
            value={typed.kind}
            onChange={(kind) => set({ kind })}
          />
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {(isCompany || typed.companyName || errors.companyName) && (
              <TextField
                label="Firma"
                className="sm:col-span-2"
                value={typed.companyName}
                maxLength={CONTACT_LIMITS.name}
                error={errors.companyName}
                onChange={(companyName) => set({ companyName })}
              />
            )}
            {(!isCompany || typed.firstName || typed.lastName) && (
              <>
                <TextField
                  label="Vorname"
                  value={typed.firstName}
                  maxLength={CONTACT_LIMITS.name}
                  error={errors.firstName}
                  onChange={(firstName) => set({ firstName })}
                />
                <TextField
                  label="Nachname"
                  value={typed.lastName}
                  maxLength={CONTACT_LIMITS.name}
                  error={errors.lastName}
                  onChange={(lastName) => set({ lastName })}
                />
              </>
            )}
          </div>
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            <div>
              {typed.emails.map((email, index) => (
                <div key={index} className="mb-2 flex items-end gap-1">
                  <TextField
                    label={index ? "Weitere E-Mail-Adresse" : "E-Mail"}
                    type="email"
                    className="flex-1"
                    value={email}
                    error={errors[`emails.${index}`]}
                    onChange={(value) => change("emails", index, value)}
                  />
                  {index > 0 && (
                    <RemoveButton
                      label="E-Mail-Adresse entfernen"
                      onClick={() => remove("emails", index)}
                    />
                  )}
                </div>
              ))}
              <AddButton onClick={() => set({ emails: [...typed.emails, ""] })}>
                Weitere E-Mail-Adresse
              </AddButton>
            </div>
            <div>
              {typed.phones.map((phone, index) => (
                <div key={index} className="mb-2 flex items-end gap-1">
                  <TextField
                    label={index ? "Weitere Telefonnummer" : "Telefon"}
                    type="tel"
                    className="flex-1"
                    value={phone}
                    error={errors[`phones.${index}`]}
                    onChange={(value) => change("phones", index, value)}
                  />
                  {index > 0 && (
                    <RemoveButton
                      label="Telefonnummer entfernen"
                      onClick={() => remove("phones", index)}
                    />
                  )}
                </div>
              ))}
              <AddButton onClick={() => set({ phones: [...typed.phones, ""] })}>
                Weitere Telefonnummer
              </AddButton>
            </div>
          </div>
        </div>
      </Card>

      <Card title="Adressen" className="mt-4">
        {typed.addresses.map((address, index) => (
          <div
            key={index}
            className="mb-3 grid items-start gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
          >
            <TextField
              label="Adresse"
              rows={2}
              value={address.text}
              error={errors[`addresses.${index}`]}
              onChange={(text) =>
                change("addresses", index, { ...address, text })
              }
            />
            <TextField
              label="Wofür (wenn mehrere)"
              placeholder="z. B. Baustelle"
              value={address.label}
              maxLength={CONTACT_LIMITS.label}
              onChange={(label) =>
                change("addresses", index, { ...address, label })
              }
            />
            {index > 0 && (
              <div className="sm:mt-6">
                <RemoveButton
                  label="Adresse entfernen"
                  onClick={() => remove("addresses", index)}
                />
              </div>
            )}
          </div>
        ))}
        <AddButton
          onClick={() =>
            set({ addresses: [...typed.addresses, EMPTY_ADDRESS] })
          }
        >
          Weitere Adresse
        </AddButton>
      </Card>

      <Card title="Ansprechpersonen" className="mt-4">
        {typed.people.map((person, index) => (
          <div
            key={index}
            className="mb-4 grid gap-x-4 gap-y-2 border-b border-gray-100 pb-4 sm:grid-cols-2"
          >
            {(
              [
                ["name", "Name", "text"],
                ["role", "Aufgabe", "text"],
                ["email", "E-Mail", "email"],
                ["phone", "Telefon", "tel"],
              ] as const
            ).map(([key, label, type]) => (
              <TextField
                key={key}
                label={label}
                type={type}
                placeholder={key === "role" ? "z. B. Bauleitung" : undefined}
                value={person[key]}
                error={errors[`people.${index}.${key}`]}
                onChange={(value) =>
                  change("people", index, { ...person, [key]: value })
                }
              />
            ))}
            <ActionButton
              variant="quiet"
              icon={X}
              className="justify-self-start"
              onClick={() => remove("people", index)}
            >
              Entfernen
            </ActionButton>
          </div>
        ))}
        <AddButton
          onClick={() => set({ people: [...typed.people, EMPTY_PERSON] })}
        >
          Ansprechperson hinzufügen
        </AddButton>
      </Card>

      <Card title="Für Sie" className="mt-4">
        <div className="space-y-3">
          <TextField
            label="Markierungen, mit Beistrich getrennt"
            placeholder="z. B. Stammkunde, Bauträger"
            value={tags}
            error={errors.tags}
            onChange={setTags}
          />
          <TextField
            label="Notiz"
            rows={4}
            value={typed.note}
            maxLength={CONTACT_LIMITS.note}
            error={errors.note}
            help="Sieht nur das Büro."
            onChange={(note) => set({ note })}
          />
        </div>
      </Card>

      <ProblemText className="mt-4">{problem?.message}</ProblemText>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isBusy}
          className={buttonClasses("primary")}
        >
          Speichern
        </button>
        <ActionButton disabled={isBusy} onClick={onClose}>
          Abbrechen
        </ActionButton>
      </div>
    </form>
  );
};
