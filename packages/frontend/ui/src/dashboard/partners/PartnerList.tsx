"use client";

import {
  ExternalLink,
  Handshake,
  Mail,
  Pencil,
  Phone,
  Plus,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  StoredPartner,
  useGetPartnersQuery,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  GOODS_GROUPS,
  GoodsGroup,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  PARTNER_KINDS,
  RELIABILITY,
  REQUEST_CHANNELS,
} from "@com.synergy/frontend-backend-dashboard/material/partner";
import { webHref } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  ActionButton,
  CheckField,
  QueryState,
  SelectField,
  TextField,
} from "../offers/fields";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { linkClasses } from "../shared/page/classes";
import { PartnerForm } from "./PartnerForm";
import { useGoodsGroups } from "./useGoodsGroups";
import { useT } from "../shared/language/useT";

/** Dealers, Subfirmen and others, with what they sell. */
export const PartnerList = () => {
  const t = useT();
  const query = useGetPartnersQuery();
  const partners = query.data?.data;
  const goodsGroups = useGoodsGroups(
    partners?.flatMap(({ goodsGroups: own }) => own)
  );
  const [search, setSearch] = useState("");
  const [goods, setGoods] = useState("");
  const [kind, setKind] = useState("");
  const [withInactive, setWithInactive] = useState(false);
  /** The id of the partner that is edited, or "new". */
  const [open, setOpen] = useState<string | null>(null);

  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return (partners ?? []).filter(
      (partner) =>
        (partner.active || withInactive) &&
        (!kind || partner.kind === kind) &&
        (!goods || partner.goodsGroups.includes(goods as GoodsGroup)) &&
        (!words ||
          `${partner.name} ${partner.contactName} ${partner.note}`
            .toLowerCase()
            .includes(words))
    );
  }, [partners, search, goods, kind, withInactive]);

  if (!partners) {
    return (
      <QueryState
        query={query}
        failed={t("Die Partner konnten nicht geladen werden.")}
      />
    );
  }
  const hasInactive = partners.some(({ active }) => !active);

  if (open === "new") {
    return <PartnerForm partner={null} onClose={() => setOpen(null)} />;
  }
  if (!partners.length) {
    return (
      <EmptyState
        icon={Handshake}
        title={t("Noch keine Partner")}
        action={
          <ActionButton
            variant="primary"
            icon={Plus}
            onClick={() => setOpen("new")}
          >
            {t("Partner anlegen")}
          </ActionButton>
        }
      >
        {t(
          "Hier stehen Händler und Subfirmen mit Ansprechpartner und Warengruppen."
        )}
      </EmptyState>
    );
  }
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <TextField
          label={t("Suchen")}
          type="search"
          placeholder={t("Name oder Notiz")}
          value={search}
          onChange={setSearch}
        />
        <SelectField
          label={t("Warengruppe")}
          empty={t("Alle")}
          options={goodsGroups}
          value={goods}
          onChange={setGoods}
        />
        <SelectField
          label={t("Art")}
          empty={t("Alle")}
          options={t.all(PARTNER_KINDS)}
          value={kind}
          onChange={setKind}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ActionButton
          variant="primary"
          icon={Plus}
          onClick={() => setOpen("new")}
        >
          {t("Partner anlegen")}
        </ActionButton>
        {hasInactive && (
          <CheckField
            label={t("Auch stillgelegte zeigen")}
            checked={withInactive}
            onChange={setWithInactive}
          />
        )}
      </div>
      {shown.length ? (
        <ul className="flex flex-col gap-3">
          {shown.map((partner) => (
            <li key={partner._id}>
              {open === partner._id ? (
                <PartnerForm partner={partner} onClose={() => setOpen(null)} />
              ) : (
                <PartnerRow
                  partner={partner}
                  onEdit={() => setOpen(partner._id)}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("Dazu gibt es keinen Partner.")}>
          {t("Bitte Suche oder Auswahl ändern.")}
        </EmptyState>
      )}
    </>
  );
};

const PartnerRow = ({
  partner,
  onEdit,
}: {
  partner: StoredPartner;
  onEdit: () => void;
}) => {
  const t = useT();
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words font-semibold text-gray-900">
            {partner.name}
          </h2>
          <p className="text-sm text-gray-600">
            {t(PARTNER_KINDS[partner.kind])}
            {partner.goodsGroups.length > 0 &&
              ` · ${partner.goodsGroups.map((group) => t(GOODS_GROUPS[group])).join(", ")}`}
          </p>
        </div>
        <ActionButton variant="quiet" icon={Pencil} onClick={onEdit}>
          <span className="max-sm:sr-only">{t("Ändern")}</span>
          <span className="sr-only"> {t(`von ${partner.name}`)}</span>
        </ActionButton>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-900">
        {!partner.active && <StatusBadge>{t("Stillgelegt")}</StatusBadge>}
        {partner.reliability && (
          <StatusBadge
            tone={
              partner.reliability === "good"
                ? "success"
                : partner.reliability === "poor"
                  ? "warning"
                  : "neutral"
            }
          >
            {t(RELIABILITY[partner.reliability])}
          </StatusBadge>
        )}
        {partner.contactName && (
          <span className="min-w-0 break-words">{partner.contactName}</span>
        )}
        {partner.email && (
          <a
            href={`mailto:${partner.email}`}
            className={`${linkClasses} inline-flex min-w-0 items-center gap-1.5 break-all`}
          >
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            {partner.email}
          </a>
        )}
        {partner.phone && (
          <a
            href={`tel:${partner.phone.replace(/[^\d+]/g, "")}`}
            className={`${linkClasses} inline-flex items-center gap-1.5`}
          >
            <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
            {partner.phone}
          </a>
        )}
        {partner.link && (
          <a
            href={webHref(partner.link)}
            target="_blank"
            rel="noreferrer"
            className={`${linkClasses} inline-flex items-center gap-1.5`}
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t(partner.requestChannel === "portal" ? "Portal" : "Website")}
          </a>
        )}
        <span className="text-gray-600">
          {t(`Anfragen per ${REQUEST_CHANNELS[partner.requestChannel]}`)}
        </span>
      </div>
      {partner.note && (
        <p className="mt-2 whitespace-pre-line break-words text-sm text-gray-600">
          {partner.note}
        </p>
      )}
    </div>
  );
};

export default PartnerList;
