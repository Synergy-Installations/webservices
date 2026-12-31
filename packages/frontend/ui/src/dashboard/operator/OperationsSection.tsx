"use client";

import { useState } from "react";
import { useGetOperationsQuery } from "@com.synergy/frontend-backend-dashboard/api/companies";
import type {
  CompanyErrors,
  OperationRow,
} from "@com.synergy/frontend-backend-dashboard/operations/notes";
import { dayText } from "../billing/texts";
import { ActionButton, QueryState } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { useT } from "../shared/language/useT";

const times = (count: number) => (count === 1 ? "1 Mal" : `${count} Mal`);
const seconds = (ms: number) =>
  `${(ms / 1000).toLocaleString("de-AT", { maximumFractionDigits: 1 })} s`;

const Rows = ({
  rows,
  value,
}: {
  rows: readonly OperationRow[];
  value: (row: OperationRow) => string;
}) => {
  const t = useT();
  return (
    <ul className="divide-y divide-gray-200">
      {rows.map((row) => (
        <li
          key={row.name}
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
        >
          <span className="min-w-0 break-words text-gray-900 [overflow-wrap:anywhere]">
            {t(row.name)}
          </span>
          <span className="text-gray-600">
            {t(`${value(row)}, zuletzt ${dayText(row.lastAt)}`)}
          </span>
        </li>
      ))}
    </ul>
  );
};

const Company = ({ company }: { company: CompanyErrors }) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <div className="min-w-0 text-sm">
          <p className="break-words font-medium text-gray-900">
            {company.name}
          </p>
          <p className="text-gray-600">
            {t(`${times(company.count)}, davon heute ${company.today}`)}
          </p>
        </div>
        <ActionButton
          variant="flush"
          className="sm:ml-0"
          onClick={() => setIsOpen(!isOpen)}
        >
          {t(isOpen ? "Zuklappen" : "Was war es?")}
          <span className="sr-only"> ({company.name})</span>
        </ActionButton>
      </div>
      {isOpen && (
        <Rows rows={company.rows} value={({ count }) => times(count)} />
      )}
    </li>
  );
};

const Nothing = ({ children }: { children: string }) => (
  <p className="text-sm text-gray-600">{children}</p>
);

/** „Betreiber“ → „Betrieb“: numbers and names of functions, no contents. */
const OperationsSection = () => {
  const t = useT();
  const query = useGetOperationsQuery();
  const page = query.data?.data;
  if (!page) {
    return (
      <QueryState
        query={query}
        failed={t("Der Betrieb konnte nicht geladen werden.")}
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-sm text-gray-600">
        {t(
          `Die letzten ${page.days} Tage. Gezählt wird, seit „Betrieb“ eingeschaltet ist. Inhalte aus den Firmen stehen hier nie.`
        )}
      </p>
      <Card title={t("Fehler je Firma")}>
        {page.companies.length ? (
          <ul className="divide-y divide-gray-200">
            {page.companies.map((company) => (
              <Company key={company.id} company={company} />
            ))}
          </ul>
        ) : (
          <Nothing>{t("Keine Fehler.")}</Nothing>
        )}
      </Card>
      <Card title={t("Langsame Abfragen")}>
        {page.slow.length ? (
          <Rows
            rows={page.slow}
            value={({ count, ms }) =>
              t(`${times(count)}, bis zu ${seconds(ms)}`)
            }
          />
        ) : (
          <Nothing>{t("Keine langsamen Abfragen.")}</Nothing>
        )}
      </Card>
      <Card title={t("Fremde Inhalte auf den Seiten")}>
        <p className="mb-2 max-w-prose text-sm text-gray-600">
          {t(
            "Das wollte eine Seite laden, obwohl es nicht auf der Liste der erlaubten Adressen steht. Bleibt die Liste ein paar Tage leer, kann Elias die Sperre scharf stellen."
          )}
        </p>
        {page.policy.length ? (
          <Rows rows={page.policy} value={({ count }) => times(count)} />
        ) : (
          <Nothing>{t("Nichts gemeldet.")}</Nothing>
        )}
      </Card>
    </div>
  );
};

export default OperationsSection;
