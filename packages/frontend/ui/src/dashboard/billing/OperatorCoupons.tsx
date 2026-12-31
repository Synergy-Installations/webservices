"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import {
  useCreateCouponMutation,
  useGetPlansQuery,
  useRetireCouponMutation,
} from "@com.synergy/frontend-backend-dashboard/api/billing";
import {
  type Coupon,
  couponProblem,
  couponText,
  parseCoupon,
} from "@com.synergy/frontend-backend-dashboard/billing/coupons";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  ActionButton,
  Choice,
  ProblemText,
  QueryState,
  TextField,
} from "../offers/fields";
import { FIELDS_WRONG, type Problem, problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";

const EMPTY = { code: "", amount: "", months: "", lastDay: "", mostUses: "" };

const CouponForm = ({ onDone }: { onDone: () => void }) => {
  const t = useT();
  const [create, { isLoading }] = useCreateCouponMutation();
  const [draft, setDraft] = useState(EMPTY);
  const [kind, setKind] = useState<"percent" | "cents">("percent");
  const [problem, setProblem] = useState<Problem | null>(null);
  const errors = problem?.fields ?? {};

  const submit = async () => {
    const { amount, ...rest } = draft;
    const parsed = parseCoupon({ ...rest, [kind]: amount });
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await create(parsed.value);
    if ("error" in result) setProblem(problemOf(result.error));
    else onDone();
  };
  const field = (
    key: keyof typeof EMPTY,
    more: Omit<
      React.ComponentProps<typeof TextField>,
      "value" | "onChange" | "error"
    >
  ) => (
    <TextField
      {...more}
      value={draft[key]}
      error={t(errors[key])}
      onChange={(value) => setDraft({ ...draft, [key]: value })}
    />
  );

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:p-4">
      {field("code", {
        label: t("Code"),
        help: t("Den gibt die Firma beim Bestellen ein."),
        maxLength: 30,
        autoFocus: true,
      })}
      <Choice
        label={t("Wie viel weniger?")}
        options={{ percent: t("Prozent"), cents: t("Betrag") }}
        value={kind}
        onChange={setKind}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("So viel weniger")}
          unit={t(kind === "percent" ? "%" : "Euro")}
          numeric
          value={draft.amount}
          error={t(errors[kind] ?? errors.percent)}
          onChange={(amount) => setDraft({ ...draft, amount })}
        />
        {field("months", {
          label: t("Wie lange"),
          unit: t("Monate"),
          numeric: true,
          help: t("Leer heißt: auf Dauer."),
        })}
        {field("lastDay", {
          label: t("Einlösen bis"),
          type: "date",
          help: t("Leer heißt: ohne Ende."),
        })}
        {field("mostUses", {
          label: t("Wie oft einlösbar"),
          numeric: true,
          help: t("Leer heißt: beliebig oft."),
        })}
      </div>
      <ProblemText>{t(problem?.message)}</ProblemText>
      <div className="flex flex-col gap-2 sm:flex-row">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          {t("Gutschein anlegen")}
        </ActionButton>
        <ActionButton disabled={isLoading} onClick={onDone}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

const CouponLine = ({ coupon }: { coupon: Coupon }) => {
  const t = useT();
  const [retire, { isLoading, error }] = useRetireCouponMutation();
  const isUsable = !couponProblem(coupon, todayInVienna());
  return (
    <li className="py-3 text-sm first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="break-all font-medium text-gray-900">
            {coupon.code}
          </span>
          <StatusBadge tone={isUsable ? "success" : "neutral"}>
            {t(isUsable ? "Einlösbar" : "Nicht mehr einlösbar")}
          </StatusBadge>
        </span>
        <ActionButton
          variant="quiet"
          isBusy={isLoading}
          onClick={() => retire({ id: coupon.id, retired: !coupon.retired })}
        >
          {t(coupon.retired ? "Wieder erlauben" : "Sperren")}
          <span className="sr-only">: {coupon.code}</span>
        </ActionButton>
      </div>
      <p className="text-gray-600">
        {[
          t(couponText(coupon)),
          t(coupon.lastDay ? `bis ${formatDay(coupon.lastDay)}` : "ohne Ende"),
          t(
            `${coupon.used}${coupon.mostUses ? ` von ${coupon.mostUses}` : ""} Mal eingelöst`
          ),
        ].join(" · ")}
      </p>
      <ProblemText>{t(error && problemOf(error).message)}</ProblemText>
    </li>
  );
};

/** Vouchers. A used one cannot be changed, only stopped. */
export const OperatorCoupons = () => {
  const t = useT();
  const query = useGetPlansQuery();
  const [isAdding, setIsAdding] = useState(false);
  const coupons = query.data?.data.coupons;
  if (!coupons) {
    return (
      <QueryState
        query={query}
        failed={t("Die Gutscheine konnten nicht geladen werden.")}
      />
    );
  }
  const add = (
    <ActionButton icon={Plus} onClick={() => setIsAdding(true)}>
      {t("Neuer Gutschein")}
    </ActionButton>
  );
  return (
    <Card
      title={t("Gutscheine")}
      action={coupons.length > 0 && !isAdding ? add : undefined}
    >
      {isAdding && <CouponForm onDone={() => setIsAdding(false)} />}
      {coupons.length ? (
        <ul className="divide-y divide-gray-100">
          {coupons.map((coupon) => (
            <CouponLine key={coupon.id} coupon={coupon} />
          ))}
        </ul>
      ) : (
        !isAdding && (
          <EmptyState title={t("Noch keine Gutscheine")} action={add} />
        )
      )}
    </Card>
  );
};

export default OperatorCoupons;
