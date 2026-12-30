"use client";

import { useState } from "react";
import {
  StoredPartner,
  useSaveArticleMutation,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  ARTICLE_LIMITS,
  ArticleInput,
  parseArticle,
  parsePurchasePrice,
} from "@com.synergy/frontend-backend-dashboard/material/article";
import type { StoredArticle } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import {
  GOODS_GROUPS,
  OFFER_GROUPS,
  ROOF_TYPES,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  centsToInput,
  formatCents,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { describeProvenance } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import {
  ActionButton,
  CheckField,
  newProvenance,
  ProblemText,
  ProvenanceFields,
  SelectField,
  TextField,
} from "../offers/fields";
import { FIELDS_WRONG, Problem, problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";

const NEW_ARTICLE: ArticleInput = {
  number: "",
  name: "",
  group: "material",
  goodsGroup: "modules",
  unit: "piece",
  partnerId: null,
  roofTypes: [],
  active: true,
};

export const ArticleForm = ({
  article,
  partners,
  onClose,
}: {
  article: StoredArticle | null;
  partners: readonly StoredPartner[];
  onClose: () => void;
}) => {
  const [draft, setDraft] = useState<ArticleInput>(article ?? NEW_ARTICLE);
  const [amount, setAmount] = useState(
    article?.price ? centsToInput(article.price.cents) : ""
  );
  // A new price is from today until somebody says otherwise.
  const [provenance, setProvenance] = useState(newProvenance);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [save, { isLoading }] = useSaveArticleMutation();
  const errors = problem?.fields ?? {};
  const set = <K extends keyof ArticleInput>(
    field: K,
    value: ArticleInput[K]
  ) => setDraft((before) => ({ ...before, [field]: value }));

  const stored = article?.price ? centsToInput(article.price.cents) : "";
  const [confirmsPrice, setConfirmsPrice] = useState(false);
  const isNewPrice =
    amount.trim() !== "" && (amount !== stored || confirmsPrice);

  const submit = async () => {
    const parsed = parseArticle(draft);
    const price = isNewPrice
      ? parsePurchasePrice({ amount, ...provenance })
      : null;
    const wrong = {
      ...("errors" in parsed ? parsed.errors : {}),
      ...(price && "error" in price ? { price: price.error } : {}),
    };
    if (Object.keys(wrong).length || "errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: wrong });
      return;
    }
    setProblem(null);
    const result = await save({
      id: article?._id ?? null,
      article: {
        ...parsed.value,
        ...(price ? { price: { amount, ...provenance } } : {}),
      },
    });
    if ("error" in result) setProblem(problemOf(result.error));
    else onClose();
  };

  return (
    <Card title={article ? article.name : "Neuer Artikel"} highlight>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <TextField
          label="Bezeichnung"
          value={draft.name}
          maxLength={ARTICLE_LIMITS.name}
          error={errors.name}
          onChange={(name) => set("name", name)}
        />
        <TextField
          label="Artikelnummer"
          value={draft.number}
          maxLength={ARTICLE_LIMITS.number}
          error={errors.number}
          onChange={(number) => set("number", number)}
        />
        <SelectField
          label="Händler"
          empty="Keiner"
          options={Object.fromEntries(
            partners
              .filter(({ _id, active }) => active || _id === draft.partnerId)
              .map(({ _id, name }) => [_id, name])
          )}
          value={draft.partnerId ?? ""}
          error={errors.partnerId}
          onChange={(partnerId) => set("partnerId", partnerId || null)}
        />
        <SelectField
          label="Warengruppe"
          options={GOODS_GROUPS}
          value={draft.goodsGroup}
          error={errors.goodsGroup}
          onChange={(value) =>
            set("goodsGroup", value as ArticleInput["goodsGroup"])
          }
        />
        <SelectField
          label="Teil des Angebots"
          options={OFFER_GROUPS}
          value={draft.group}
          error={errors.group}
          onChange={(value) => set("group", value as ArticleInput["group"])}
        />
        <SelectField
          label="Einheit"
          options={UNITS}
          value={draft.unit}
          error={errors.unit}
          onChange={(value) => set("unit", value as ArticleInput["unit"])}
        />
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm text-gray-900">
          Nur für diese Dächer{" "}
          <span className="text-gray-600">(nichts gewählt: für alle)</span>
        </legend>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(ROOF_TYPES) as (keyof typeof ROOF_TYPES)[]).map(
            (roof) => (
              <CheckField
                key={roof}
                label={ROOF_TYPES[roof]}
                checked={draft.roofTypes.includes(roof)}
                onChange={(on) =>
                  set(
                    "roofTypes",
                    on
                      ? [...draft.roofTypes, roof]
                      : draft.roofTypes.filter((entry) => entry !== roof)
                  )
                }
              />
            )
          )}
        </div>
      </fieldset>

      <h3 className="mt-4 text-sm font-semibold text-gray-900">
        Einkaufspreis
      </h3>
      {article?.price && (
        <p className="mt-1 text-sm text-gray-600">
          Jetzt: {formatCents(article.price.cents)},{" "}
          {describeProvenance(article.price)}
        </p>
      )}
      <div className="mt-2 max-w-xs">
        <TextField
          label="Netto je Einheit"
          numeric
          unit="€"
          value={amount}
          error={errors.price}
          onChange={setAmount}
        />
      </div>
      {article?.price && amount === stored && (
        <CheckField
          label="Der Preis gilt noch"
          help="Trägt einen neuen Stand ein."
          checked={confirmsPrice}
          onChange={(on) => {
            setConfirmsPrice(on);
            // The same price from the same place, only confirmed again.
            if (on && !provenance.source) {
              setProvenance({ ...provenance, source: article.price!.source });
            }
          }}
        />
      )}
      {isNewPrice && (
        <div className="mt-3">
          <ProvenanceFields value={provenance} onChange={setProvenance} />
        </div>
      )}
      {!!article?.earlierPrices.length && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer py-2 font-medium text-cyan-700">
            Frühere Preise ({article.earlierPrices.length})
          </summary>
          <ul className="flex flex-col gap-1 pb-2 text-gray-900">
            {article.earlierPrices.map((price, index) => (
              <li key={`${price.asOf}-${index}`}>
                {formatCents(price.cents)}{" "}
                <span className="text-gray-600">
                  {describeProvenance(price)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {article && (
        <CheckField
          label="Stillgelegt"
          help="Steht nicht mehr zur Auswahl. Alte Angebote bleiben, wie sie sind."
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

export default ArticleForm;
