"use client";

import { UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { useGetCompanyPeopleQuery } from "@com.synergy/frontend-backend-dashboard/api/companies";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetTeamsQuery } from "@com.synergy/frontend-backend-dashboard/api/team";
import { ActionButton, TextField } from "../offers/fields";
import { InviteForm } from "./people/InviteForm";
import { findPeople } from "./people/personDisplay";
import { PersonRow } from "./people/PersonRow";
import { SettingsLoading } from "./SettingsLoading";
import { useT } from "../shared/language/useT";

/** From here on a search helps more than it takes room. */
const SEARCH_FROM = 8;

/** „Personen“: who works in the company, inviting and removing. */
export const PeopleSettings = () => {
  const t = useT();
  const query = useGetCompanyPeopleQuery();
  const { me, isOperator } = useAccess();
  // Without teams the choice is simply not there.
  const teamList = useGetTeamsQuery().data?.data;
  const teams = useMemo(
    () =>
      Object.fromEntries(
        (teamList ?? [])
          .filter((team) => team.active !== false)
          .map((team) => [String(team._id), String(team.name)])
      ),
    [teamList]
  );
  const [isInviting, setIsInviting] = useState(false);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const people = query.data?.data;
  if (!people || !me) return <SettingsLoading query={query} />;
  const shown = findPeople(people, search);

  return (
    <div className="flex flex-col gap-4">
      {isInviting ? (
        <InviteForm
          isOperator={isOperator}
          teams={teams}
          onDone={(sentence) => {
            setIsInviting(false);
            setMessage(sentence);
          }}
          onCancel={() => setIsInviting(false)}
        />
      ) : (
        <div>
          <ActionButton
            variant="primary"
            icon={UserPlus}
            onClick={() => {
              setMessage("");
              setIsInviting(true);
            }}
          >
            {t("Person einladen")}
          </ActionButton>
        </div>
      )}
      {/* Always there, so that a screen reader hears it. */}
      <p role="status" className="text-sm text-green-800 empty:hidden">
        {t(message)}
      </p>
      {people.length >= SEARCH_FROM && (
        <TextField
          label={t("Suchen")}
          type="search"
          placeholder={t("Name oder E-Mail-Adresse")}
          value={search}
          onChange={setSearch}
        />
      )}
      {shown.length === 0 && (
        <p className="text-sm text-gray-600">
          {t(
            people.length
              ? "Niemand passt zu Ihrer Suche."
              : "Hier steht noch niemand."
          )}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {shown.map((person) => (
          <PersonRow
            key={person._id}
            person={person}
            isSelf={person._id === me.dbUserId}
            teams={teams}
            companyName={me.company.name}
            onDone={setMessage}
          />
        ))}
      </ul>
    </div>
  );
};

export default PeopleSettings;
