"use client";

import { useEffect, useState } from "react";
import { useGetPartnersQuery } from "@com.synergy/frontend-backend-dashboard/api/prices";
import { useGetTeamsQuery } from "@com.synergy/frontend-backend-dashboard/api/team";
import type {
  ImportTable,
  TableOptions,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import {
  type GoodsGroup,
  OFFER_GROUPS,
  type OfferGroup,
  type Unit,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import { SelectField, TextField } from "../offers/fields";
import { useGoodsGroups } from "../partners/useGoodsGroups";
import { useT } from "../shared/language/useT";

type Props = {
  table: ImportTable;
  disabled: boolean;
  onChange: (options: Partial<TableOptions>) => void;
};

/** What the list does not say itself, for all of its rows. */
export const TableOptionFields = (props: Props) => {
  const { targets, mapping } = props.table;
  return (
    <>
      {targets.includes("contact") && <TagField {...props} />}
      {targets.includes("article") && <ArticleFields {...props} />}
      {targets.includes("booking") && !mapping.includes("booking.team") && (
        <TeamField {...props} />
      )}
    </>
  );
};

/** Saved when the field is left: not with every letter. */
function useTyped(stored: string, save: (value: string) => void) {
  const [value, setValue] = useState(stored);
  useEffect(() => setValue(stored), [stored]);
  return {
    value,
    onChange: setValue,
    onBlur: () => {
      if (value.trim() !== stored) save(value.trim());
    },
  };
}

const TagField = ({ table, disabled, onChange }: Props) => {
  const t = useT();
  const { onBlur, ...tag } = useTyped(table.options.tag, (value) =>
    onChange({ tag: value })
  );
  return (
    <div onBlur={onBlur}>
      <TextField
        className="sm:max-w-sm"
        label={t("Markierung für alle aus dieser Liste (wenn Sie möchten)")}
        placeholder={t("z. B. Messe 2027")}
        maxLength={40}
        disabled={disabled}
        {...tag}
      />
    </div>
  );
};

const ArticleFields = ({ table, disabled, onChange }: Props) => {
  const t = useT();
  const { options, mapping } = table;
  const goodsGroups = useGoodsGroups();
  const partners = useGetPartnersQuery().data?.data ?? [];
  const { onBlur, ...day } = useTyped(
    options.priceDay,
    (priceDay) => priceDay && onChange({ priceDay })
  );
  return (
    <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
      {!mapping.includes("article.dealer") && (
        <SelectField
          label={t("Von welchem Händler?")}
          empty={t("Ohne Händler")}
          options={Object.fromEntries(
            partners
              .filter(({ active, kind }) => active && kind === "dealer")
              .map(({ _id, name }) => [_id, name])
          )}
          value={options.partnerId ?? ""}
          disabled={disabled}
          onChange={(partnerId) => onChange({ partnerId: partnerId || null })}
        />
      )}
      <div onBlur={onBlur}>
        <TextField
          type="date"
          label={t("Die Preise gelten seit")}
          disabled={disabled}
          {...day}
        />
      </div>
      <SelectField
        label={t("Warengruppe")}
        options={goodsGroups}
        value={options.goodsGroup}
        disabled={disabled}
        onChange={(value) => onChange({ goodsGroup: value as GoodsGroup })}
      />
      <SelectField
        label={t("Teil des Angebots")}
        options={t.all(OFFER_GROUPS)}
        value={options.group}
        disabled={disabled}
        onChange={(value) => onChange({ group: value as OfferGroup })}
      />
      <SelectField
        label={t("Einheit, wenn keine dasteht")}
        options={t.all(UNITS)}
        value={options.unit}
        disabled={disabled}
        onChange={(value) => onChange({ unit: value as Unit })}
      />
    </div>
  );
};

const TeamField = ({ table, disabled, onChange }: Props) => {
  const t = useT();
  const teams = useGetTeamsQuery().data?.data ?? [];
  return (
    <SelectField
      className="sm:max-w-sm"
      label={t("Montageteam für alle Termine")}
      empty={t("Bitte wählen")}
      options={Object.fromEntries(
        teams
          .filter(({ active }) => active)
          .map(({ _id, name }) => [String(_id), name])
      )}
      value={table.options.teamId ?? ""}
      disabled={disabled}
      onChange={(teamId) => onChange({ teamId: teamId || null })}
    />
  );
};
