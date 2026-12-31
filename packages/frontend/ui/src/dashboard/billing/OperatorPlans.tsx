"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import {
  useAnnounceNewPriceMutation,
  useDeletePlanMutation,
  useGetPlansQuery,
  useRetirePlanMutation,
} from "@com.synergy/frontend-backend-dashboard/api/billing";
import type { PlansPage } from "@com.synergy/frontend-backend-dashboard/billing/pages";
import { priceText } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { NEW_COMPANY_KINDS } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import {
  ActionButton,
  MoreMenu,
  ProblemText,
  QueryState,
  Question,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { PlanForm } from "./PlanForm";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";
import { useT } from "../shared/language/useT";

type PlanRow = PlansPage["plans"][number];

const companiesText = (count: number) =>
  count === 1 ? "1 Firma" : `${count} Firmen`;

const pricesText = ({ monthCents, yearCents }: PlanRow, t: Translate): string =>
  [
    monthCents !== null && t(priceText(monthCents, "month")),
    yearCents !== null && t(priceText(yearCents, "year")),
  ]
    .filter(Boolean)
    .join(` ${t("oder")} `);

const PlanLine = ({
  plan,
  noticeDays,
  onEdit,
  onDone,
}: {
  plan: PlanRow;
  noticeDays: number;
  onEdit: () => void;
  onDone: (text: string) => void;
}) => {
  const t = useT();
  const [question, setQuestion] = useState<"delete" | "announce" | null>(null);
  const [retire, retiring] = useRetirePlanMutation();
  const [remove, removing] = useDeletePlanMutation();
  const [announce, announcing] = useAnnounceNewPriceMutation();
  const error = retiring.error ?? removing.error ?? announcing.error;

  const run = async (
    action: Promise<{ error?: unknown; data?: unknown }>,
    text: string
  ) => {
    const result = await action;
    if (result.error) return;
    setQuestion(null);
    onDone(text);
  };

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 break-words font-medium text-gray-900">
          {plan.name}
        </span>
        <StatusBadge
          tone={plan.retired ? "neutral" : plan.visible ? "success" : "info"}
        >
          {t(
            plan.retired
              ? "Ausgelaufen"
              : plan.visible
                ? "Zur Auswahl"
                : "Nicht zur Auswahl"
          )}
        </StatusBadge>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {[
          pricesText(plan, t),
          plan.kinds.map((kind) => t(NEW_COMPANY_KINDS[kind])).join(", "),
          t(companiesText(plan.companies)),
        ].join(" · ")}
      </p>
      {plan.oldPrices > 0 && question !== "announce" && (
        <p className="mt-1 text-sm text-amber-900">
          {t(`${companiesText(plan.oldPrices)} mit altem Preis`)}
        </p>
      )}
      {question === "announce" ? (
        <div className="mt-3">
          <Question
            confirm={t("Neuen Preis ankündigen")}
            isBusy={announcing.isLoading}
            onConfirm={async () => {
              const result = await announce(plan.id);
              if ("error" in result) return;
              setQuestion(null);
              onDone(
                t(
                  `Angekündigt: ${companiesText(result.data?.data.companies ?? 0)}.`
                )
              );
            }}
            onCancel={() => setQuestion(null)}
          >
            {t(
              `${companiesText(plan.oldPrices)} ${plan.oldPrices === 1 ? "bekommt" : "bekommen"} jetzt eine E-Mail. Der neue Preis gilt ab der ersten Rechnung, die mindestens ${noticeDays} Tage danach kommt.`
            )}
          </Question>
        </div>
      ) : question === "delete" ? (
        <div className="mt-3">
          <Question
            confirm={t("Löschen")}
            variant="danger"
            isBusy={removing.isLoading}
            onConfirm={() =>
              run(remove(plan.id), t(`„${plan.name}“ ist gelöscht.`))
            }
            onCancel={() => setQuestion(null)}
          >
            {t(
              `„${plan.name}“ löschen? Das geht nur, solange es niemand hatte.`
            )}
          </Question>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <ActionButton onClick={onEdit}>
            {t("Ändern")}
            <span className="sr-only">: {plan.name}</span>
          </ActionButton>
          <MoreMenu
            about={plan.name}
            disabled={retiring.isLoading}
            actions={[
              plan.oldPrices > 0 && {
                label: t("Neuen Preis ankündigen"),
                onClick: () => setQuestion("announce"),
              },
              {
                label: t(plan.retired ? "Wieder anbieten" : "Auslaufen lassen"),
                onClick: () => {
                  run(
                    retire({ id: plan.id, retired: !plan.retired }),
                    t(
                      plan.retired
                        ? `„${plan.name}“ gibt es wieder.`
                        : `„${plan.name}“ kann niemand mehr neu wählen. Wer es hat, behält es.`
                    )
                  ).catch(() => undefined);
                },
              },
              plan.companies === 0 && {
                label: t("Löschen"),
                isDanger: true,
                onClick: () => setQuestion("delete"),
              },
            ]}
          />
        </div>
      )}
      <ProblemText className="mt-2">
        {t(error && problemOf(error).message)}
      </ProblemText>
    </li>
  );
};

/** What can be chosen, and what it costs. */
export const OperatorPlans = () => {
  const t = useT();
  const query = useGetPlansQuery();
  const [editing, setEditing] = useState<PlanRow | "new" | null>(null);
  const [done, setDone] = useState("");
  const page = query.data?.data;
  if (!page) {
    return (
      <QueryState
        query={query}
        failed={t("Die Pakete konnten nicht geladen werden.")}
      />
    );
  }
  if (editing) {
    const plan = editing === "new" ? null : editing;
    return (
      <PlanForm
        plan={plan}
        companies={plan?.companies}
        onDone={(text) => {
          setEditing(null);
          setDone(text);
        }}
        onCancel={() => setEditing(null)}
      />
    );
  }
  const add = (isMain: boolean) => (
    <ActionButton
      icon={Plus}
      variant={isMain ? "primary" : "secondary"}
      onClick={() => {
        setDone("");
        setEditing("new");
      }}
    >
      {t("Neues Paket")}
    </ActionButton>
  );
  return (
    <Card title={t("Pakete")} action={page.plans.length > 0 && add(false)}>
      <p
        role="status"
        className="mb-3 text-sm font-medium text-green-800 empty:hidden"
      >
        {t(done)}
      </p>
      {page.plans.length ? (
        <ul className="divide-y divide-gray-100">
          {page.plans.map((plan) => (
            <PlanLine
              key={plan.id}
              plan={plan}
              noticeDays={page.noticeDays}
              onEdit={() => {
                setDone("");
                setEditing(plan);
              }}
              onDone={setDone}
            />
          ))}
        </ul>
      ) : (
        <EmptyState title={t("Noch keine Pakete")} action={add(true)}>
          {t("Ohne Paket gibt es keine Grenzen und keine Rechnungen.")}
        </EmptyState>
      )}
    </Card>
  );
};

export default OperatorPlans;
