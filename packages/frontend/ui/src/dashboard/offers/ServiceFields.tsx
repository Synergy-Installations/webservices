"use client";

import type { StoredArticle } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import { UNITS } from "@com.synergy/frontend-backend-dashboard/material/groups";
import type {
  CalculationInput,
  OfferVariant,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import type { CalculationValues } from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  ServiceInput,
  usualArticleQuantity,
  usualPositionQuantity,
} from "@com.synergy/frontend-backend-dashboard/offers/serviceCalculation";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  PositionUnit,
  pricesOf,
  ServicePosition,
  unitCost,
} from "@com.synergy/frontend-backend-dashboard/services/positions";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { ArticleChoice } from "./ArticleChoice";
import {
  CalculationDraft,
  numberText,
  ServiceDraft,
  serviceDraftOf,
} from "./calculationDraft";
import { CheckField, TextField } from "./fields";

/**
 * Which services of the Anfrage this offer is about: one offer for all of
 * them, or one for each. Nothing to choose for Photovoltaik alone.
 */
export const ServiceChoice = ({
  project,
  draft,
  onChange,
}: {
  project: CalculationInput;
  draft: CalculationDraft;
  onChange: (change: Partial<CalculationDraft>) => void;
}) => {
  const t = useT();
  const { services: offered = [], plant } = project;
  const chosen = draft.services ?? [];
  // What an older offer is about stays to choose, also if it left the project.
  const others = [
    ...offered,
    ...chosen.filter(({ key }) => offered.every((entry) => entry.key !== key)),
  ];
  const plantService = plant ?? draft.plant;
  if (!others.length || others.length + (plantService ? 1 : 0) < 2) {
    return null;
  }
  const count = chosen.length + (draft.plant ? 1 : 0);
  return (
    <fieldset>
      <legend className="text-sm text-gray-900">
        {t("Leistungen in diesem Angebot")}
      </legend>
      <div className="grid sm:grid-cols-2">
        {plantService && (
          <CheckField
            label={plantService.name}
            checked={!!draft.plant || !chosen.length}
            // An offer about nothing makes no sense.
            disabled={!chosen.length || (!!draft.plant && count === 1)}
            onChange={(on) => onChange({ plant: on ? plantService : null })}
          />
        )}
        {others.map(({ key, name }) => {
          const isChosen = chosen.some((service) => service.key === key);
          return (
            <CheckField
              key={key}
              label={name}
              checked={isChosen}
              disabled={isChosen && count === 1}
              onChange={(on) => {
                const start = offered.find((service) => service.key === key);
                const next = on
                  ? start
                    ? [...chosen, serviceDraftOf(start)]
                    : chosen
                  : chosen.filter((service) => service.key !== key);
                onChange({
                  services: next,
                  // Without others it is an offer for Photovoltaik as ever.
                  ...(chosen.length ? {} : { plant: plantService ?? null }),
                });
              }}
            />
          );
        })}
      </div>
    </fieldset>
  );
};

const UNIT_WORDS: Record<Exclude<PositionUnit, "measure">, string> = {
  piece: UNITS.piece,
  hour: UNITS.hour,
  metre: UNITS.metre,
  flat: UNITS.flat,
};

/** A service in the calculation: its size, its positions, its articles. */
export const ServiceFields = ({
  service,
  read,
  values,
  articles,
  variant,
  errors,
  onChange,
}: {
  service: ServiceDraft;
  /** The same as numbers. */
  read: ServiceInput | undefined;
  values: CalculationValues;
  articles: readonly StoredArticle[];
  variant: OfferVariant;
  errors: Record<string, string | undefined>;
  onChange: (service: ServiceDraft) => void;
}) => {
  const t = useT();
  const { key, name, label, unit } = service;
  const { positions } = pricesOf(service, values.services);
  const units = read?.units ?? null;
  const place = `services.${key}`;
  const withMaterial = variant !== "labourOnly";
  const chosenGoods = service.articles.flatMap(
    ({ articleId }) =>
      articles.find(({ _id }) => _id === articleId)?.goodsGroup ?? []
  );
  const setPositions = (next: ServiceDraft["positions"]) =>
    onChange({ ...service, positions: next });

  const priceWords = (position: ServicePosition): string => {
    if (position.goods && chosenGoods.includes(position.goods)) {
      return t("Kommt vom gewählten Artikel");
    }
    const cost = unitCost(position, unit, values.check.hourCents);
    return t(
      cost.cents === null
        ? cost.lacks === "price"
          ? "Preis fehlt"
          : "Stundensatz fehlt"
        : `Kosten ${formatCents(cost.cents)} je Einheit`
    );
  };

  return (
    <Card title={name}>
      {(label || unit) && (
        <TextField
          label={label || t("Umfang")}
          className="mb-4 max-w-[14rem]"
          numeric
          unit={unit}
          value={service.units}
          error={t(errors[`${place}.units`])}
          onChange={(text) => onChange({ ...service, units: text })}
        />
      )}
      <h3 className="text-sm font-semibold text-gray-900">
        {t("Typische Positionen")}
      </h3>
      {positions.length ? (
        <ul className="divide-y divide-gray-100">
          {positions.map((position) => {
            const chosen = service.positions.find(
              ({ id }) => id === position.id
            );
            const usual = usualPositionQuantity(position, { units });
            return (
              <li
                key={position.id}
                className="flex flex-wrap items-start gap-x-3 pb-1"
              >
                <div className="min-w-0 flex-1 basis-52">
                  <CheckField
                    label={position.name}
                    help={chosen ? priceWords(position) : undefined}
                    checked={!!chosen}
                    onChange={(on) =>
                      setPositions(
                        on
                          ? [
                              ...service.positions,
                              { id: position.id, quantity: "" },
                            ]
                          : service.positions.filter(
                              ({ id }) => id !== position.id
                            )
                      )
                    }
                  />
                </div>
                {chosen && (
                  <TextField
                    label={t(`Menge von ${position.name}`)}
                    hideLabel
                    numeric
                    className="my-1 ml-8 w-52 sm:ml-0 [&_input]:w-28 [&_input]:flex-none"
                    unit={
                      position.unit === "measure"
                        ? unit
                        : t(UNIT_WORDS[position.unit])
                    }
                    placeholder={numberText(usual)}
                    value={chosen.quantity}
                    error={t(errors[`${place}.positions.${position.id}`])}
                    onChange={(quantity) =>
                      setPositions(
                        service.positions.map((entry) =>
                          entry.id === position.id
                            ? { ...entry, quantity }
                            : entry
                        )
                      )
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-gray-600">
          {t("Für diese Leistung gibt es noch keine typischen Positionen.")}{" "}
          <Link
            href="/dashboard/partner"
            target="_blank"
            className={linkClasses}
          >
            {t("Partner & Preise")}
          </Link>
        </p>
      )}
      {withMaterial && (
        <ArticleChoice
          chosen={service.articles}
          articles={articles}
          errorOf={(id) => errors[`${place}.articles.${id}`]}
          usualOf={(article) =>
            usualArticleQuantity(article, { ...service, units })
          }
          onChange={(next) => onChange({ ...service, articles: next })}
        />
      )}
    </Card>
  );
};

export default ServiceFields;
