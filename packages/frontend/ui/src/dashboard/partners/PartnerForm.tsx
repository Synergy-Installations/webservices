"use client";

import { useState } from "react";
import {
  StoredPartner,
  useSavePartnerMutation,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import { GOODS_GROUPS } from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  PARTNER_KINDS,
  PARTNER_LIMITS,
  PartnerInput,
  parsePartner,
  RELIABILITY,
  REQUEST_CHANNELS,
} from "@com.synergy/frontend-backend-dashboard/material/partner";
import {
  ActionButton,
  CheckField,
  ProblemText,
  SelectField,
  TextField,
} from "../offers/fields";
import { FIELDS_WRONG, Problem, problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";

const NEW_PARTNER: PartnerInput = {
  kind: "dealer",
  name: "",
  goodsGroups: [],
  requestChannel: "email",
  contactName: "",
  email: "",
  phone: "",
  link: "",
  note: "",
  reliability: null,
  active: true,
};

export const PartnerForm = ({
  partner,
  onClose,
}: {
  partner: StoredPartner | null;
  onClose: () => void;
}) => {
  const [draft, setDraft] = useState<PartnerInput>(partner ?? NEW_PARTNER);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [save, { isLoading }] = useSavePartnerMutation();
  const errors = problem?.fields ?? {};
  const set = <K extends keyof PartnerInput>(
    field: K,
    value: PartnerInput[K]
  ) => setDraft((before) => ({ ...before, [field]: value }));
  const text = (
    field: "name" | "contactName" | "email" | "phone" | "link" | "note"
  ) => ({
    value: draft[field],
    maxLength: PARTNER_LIMITS[field],
    error: errors[field],
    onChange: (value: string) => set(field, value),
  });

  const submit = async () => {
    const parsed = parsePartner(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save({
      id: partner?._id ?? null,
      partner: parsed.value,
    });
    if ("error" in result) setProblem(problemOf(result.error));
    else onClose();
  };

  return (
    <Card title={partner ? partner.name : "Neuer Partner"} highlight>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <TextField label="Name" {...text("name")} />
        <SelectField
          label="Art"
          options={PARTNER_KINDS}
          value={draft.kind}
          error={errors.kind}
          onChange={(kind) => set("kind", kind as PartnerInput["kind"])}
        />
        <TextField label="Ansprechpartner" {...text("contactName")} />
        <SelectField
          label="Preise anfragen per"
          options={REQUEST_CHANNELS}
          value={draft.requestChannel}
          error={errors.requestChannel}
          onChange={(channel) =>
            set("requestChannel", channel as PartnerInput["requestChannel"])
          }
        />
        <TextField label="E-Mail" type="email" {...text("email")} />
        <TextField label="Telefon" type="tel" {...text("phone")} />
        <TextField label="Portal oder Website" {...text("link")} />
        <SelectField
          label="Einschätzung"
          empty="Noch keine"
          help="Sieht nur das Büro."
          options={RELIABILITY}
          value={draft.reliability ?? ""}
          error={errors.reliability}
          onChange={(value) =>
            set("reliability", (value || null) as PartnerInput["reliability"])
          }
        />
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm text-gray-900">Warengruppen</legend>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(GOODS_GROUPS) as (keyof typeof GOODS_GROUPS)[]).map(
            (group) => (
              <CheckField
                key={group}
                label={GOODS_GROUPS[group]}
                checked={draft.goodsGroups.includes(group)}
                onChange={(on) =>
                  set(
                    "goodsGroups",
                    on
                      ? [...draft.goodsGroups, group]
                      : draft.goodsGroups.filter((entry) => entry !== group)
                  )
                }
              />
            )
          )}
        </div>
      </fieldset>
      <TextField
        label="Notiz"
        rows={3}
        className="mt-3"
        help="Sieht nur das Büro."
        {...text("note")}
      />
      {partner && (
        <CheckField
          label="Stillgelegt"
          help="Wird nicht mehr angeboten. Alte Angebote bleiben, wie sie sind."
          checked={!draft.active}
          onChange={(off) => set("active", !off)}
        />
      )}
      <ProblemText className="mt-3">{problem?.message}</ProblemText>
      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          Speichern
        </ActionButton>
        <ActionButton variant="quiet" disabled={isLoading} onClick={onClose}>
          Abbrechen
        </ActionButton>
      </div>
    </Card>
  );
};

export default PartnerForm;
