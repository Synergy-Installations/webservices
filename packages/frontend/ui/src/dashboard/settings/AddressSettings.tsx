"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useGetCompanyAddressQuery } from "@com.synergy/frontend-backend-dashboard/api/companies";
import {
  PLAN_HINT,
  runsInApp,
} from "@com.synergy/frontend-backend-dashboard/billing/planHint";
import { MAX_DOMAINS } from "@com.synergy/frontend-backend-dashboard/companies/domains";
import { ActionButton } from "../offers/fields";
import { DomainCard } from "./addresses/DomainCard";
import { NewDomain } from "./addresses/NewDomain";
import { SlugCard } from "./addresses/SlugCard";
import { SettingsLoading } from "./SettingsLoading";
import { useT } from "../shared/language/useT";

/** „Adressen“: `<firma>.synergie.cc` and own domains. */
export const AddressSettings = () => {
  const t = useT();
  const query = useGetCompanyAddressQuery();
  const [isAdding, setIsAdding] = useState(false);
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  const { domains, mayAddDomains, isReady, mayHaveDashboard } = data;

  return (
    <div className="flex flex-col gap-4">
      <SlugCard slug={data.slug} />
      <div>
        <h3 className="text-base font-semibold text-gray-900">
          {t("Eigene Adressen")}
        </h3>
        <p className="mt-1 max-w-prose text-sm text-gray-600">
          {t(
            "Zum Beispiel portal.firma.at. Dafür tragen Sie bei Ihrem Domain-Anbieter zwei bis drei Zeilen ein; welche, steht dann hier. Das kann auch die Person machen, die Ihre Website betreut."
          )}
        </p>
      </div>
      {domains.map((domain) => (
        <DomainCard
          key={domain.id}
          domain={domain}
          mayHaveDashboard={mayHaveDashboard}
        />
      ))}
      {isAdding ? (
        <NewDomain
          mayHaveDashboard={mayHaveDashboard}
          onDone={() => setIsAdding(false)}
        />
      ) : !mayAddDomains ? (
        <p className="text-sm text-gray-600">
          {t("Eigene Adressen sind in Ihrem Paket nicht enthalten.")}
          {!runsInApp() && ` ${t(PLAN_HINT)}`}
        </p>
      ) : !isReady ? (
        <p className="text-sm text-gray-600">
          {t(
            "Eigene Adressen sind noch nicht ganz eingerichtet. Bitte schreiben Sie SYNERGIE, wenn Sie eine brauchen."
          )}
        </p>
      ) : (
        domains.length < MAX_DOMAINS && (
          <div>
            <ActionButton icon={Plus} onClick={() => setIsAdding(true)}>
              {t("Eigene Adresse hinzufügen")}
            </ActionButton>
          </div>
        )
      )}
    </div>
  );
};

export default AddressSettings;
