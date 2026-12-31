"use client";

import { Building2, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import {
  type ListedCompany,
  useGetCompaniesQuery,
} from "@com.synergy/frontend-backend-dashboard/api/companies";
import {
  slugHost,
  STATE_NAMES,
} from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, Hint, QueryState, TextField } from "../offers/fields";
import { focusRing } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import {
  findCompanies,
  KIND_NAMES,
  numbersOf,
  STATE_TONES,
} from "./companies/companyDisplay";
import { NewCompanyForm } from "./companies/NewCompanyForm";

/** „Firmen“ of the operator: all companies with counts, never contents. */
export const CompanyList = () => {
  const query = useGetCompaniesQuery();
  const [search, setSearch] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [message, setMessage] = useState("");
  const data = query.data?.data;
  if (!data) {
    return (
      <QueryState
        query={query}
        failed="Die Firmen konnten nicht geladen werden."
      />
    );
  }
  const shown = findCompanies(data.companies, search);
  const hasOthers = data.companies.length > 1;

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-sm text-gray-600">
        Sie sehen nur Zahlen. Projekte, Nachrichten, Kunden und Preise anderer
        Firmen können Sie nicht öffnen, außer die Firma gibt Ihnen Zugang.
      </p>
      {isCreating ? (
        <NewCompanyForm
          onDone={(sentence) => {
            setIsCreating(false);
            setMessage(sentence);
          }}
          onCancel={() => setIsCreating(false)}
        />
      ) : (
        data.mayCreate && (
          <div>
            <ActionButton
              variant="primary"
              icon={Plus}
              onClick={() => {
                setMessage("");
                setIsCreating(true);
              }}
            >
              Neue Firma
            </ActionButton>
          </div>
        )
      )}
      <p role="status" className="text-sm text-green-800 empty:hidden">
        {message}
      </p>
      {data.missingForDomains.length > 0 && (
        <Hint title="Eigene Adressen sind noch nicht eingerichtet">
          <p>
            Firmen können noch keine eigene Adresse wie portal.firma.at
            hinzufügen. Es fehlt bei Vercel: {data.missingForDomains.join(", ")}
            . Alles andere funktioniert. Die Anleitung steht in docs/firmen.md.
          </p>
        </Hint>
      )}
      {hasOthers && (
        <TextField
          label="Suchen"
          type="search"
          placeholder="Name, Adresse, Art oder Zustand"
          value={search}
          onChange={setSearch}
        />
      )}
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {shown.map((company) => (
            <CompanyRow key={company.id} company={company} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">Keine Firma passt dazu.</p>
      )}
      {!hasOthers && !isCreating && (
        <EmptyState icon={Building2} title="Noch keine andere Firma">
          Jede Firma bekommt einen eigenen Bereich, in den nur ihre Leute sehen.
        </EmptyState>
      )}
    </div>
  );
};

const CompanyRow = ({ company }: { company: ListedCompany }) => {
  const isOperator = company.kind === "operator";
  const content = (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words font-semibold text-gray-900">
            {company.name}
          </p>
          <p className="break-all text-sm text-gray-600">
            {[KIND_NAMES[company.kind], company.slug && slugHost(company.slug)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-3">
          <StatusBadge
            tone={
              company.awaitsRelease ? "warning" : STATE_TONES[company.state]
            }
          >
            {company.awaitsRelease
              ? "Wartet auf Freigabe"
              : STATE_NAMES[company.state]}
          </StatusBadge>
          {!isOperator && (
            <ChevronRight
              className="h-5 w-5 text-gray-400"
              aria-hidden="true"
            />
          )}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-5">
        {numbersOf(company, new Date()).map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-gray-600">{label}</dt>
            <dd className="break-words text-gray-900">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
  const box =
    "block rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5";
  return (
    <li>
      {isOperator ? (
        <div className={box}>{content}</div>
      ) : (
        <Link
          href={`/dashboard/betreiber/firmen/${company.id}`}
          className={`${box} hover:border-gray-300 ${focusRing}`}
        >
          {content}
        </Link>
      )}
    </li>
  );
};

export default CompanyList;
