"use client";

import { useMemo, useState } from "react";
import {
  useGetArticlesQuery,
  useGetCalculationValuesQuery,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  OFFER_GROUPS,
  OfferGroup,
  ROOF_TYPES,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  calculate,
  CalculationInput,
  COMPONENT_LABELS,
  OFFER_VARIANTS,
  OfferVariant,
  readCalculationInput,
  usualQuantity,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import {
  CUSTOMER_TYPES,
  CustomerType,
  EFFORT_SURCHARGES,
  PARTNER_SCOPES,
  SURCHARGES,
} from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import { servicesOfInput } from "@com.synergy/frontend-backend-dashboard/offers/serviceCalculation";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  COMPONENT_KEYS,
  HANDOVER_LEVELS,
  HANDOVER_OPTIONS,
} from "@com.synergy/frontend-backend-dashboard/templates/stepTemplates";
import { Card } from "../shared/page/Card";
import { ArticleChoice } from "./ArticleChoice";
import {
  bodyOf,
  CalculationDraft,
  draftOf,
  numberText,
} from "./calculationDraft";
import { CalculationResult } from "./CalculationResult";
import {
  ActionButton,
  CheckField,
  Choice,
  ProblemText,
  QueryState,
  SelectField,
  TextField,
} from "./fields";
import type { Problem } from "./problem";
import { ServiceChoice, ServiceFields } from "./ServiceFields";
import { TaxFields } from "./TaxFields";
import { useT } from "../shared/language/useT";

const COMPONENTS = COMPONENT_KEYS;

/**
 * „Kalkulation“: what is to be done, and next to it what it costs. Calculated
 * here while typing; what counts is calculated again on the server.
 */
export const CalculationForm = ({
  start,
  project,
  submitLabel,
  isBusy,
  problem,
  onSubmit,
  onCancel,
}: {
  start: CalculationInput;
  /** What the Anfrage itself begins with: all its services to choose from. */
  project: CalculationInput;
  submitLabel: string;
  isBusy: boolean;
  problem: Problem | null;
  onSubmit: (calculation: unknown) => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const valuesQuery = useGetCalculationValuesQuery();
  const articlesQuery = useGetArticlesQuery();
  const { priceMaxAgeDays } = useFeatures().configOf("dealers");
  const [draft, setDraft] = useState<CalculationDraft>(() => draftOf(start));
  const [wasTried, setWasTried] = useState(false);
  const values = valuesQuery.data?.data;
  const articles = articlesQuery.data?.data;

  const { input, errors: typedErrors } = useMemo(
    () => readCalculationInput(bodyOf(draft)),
    [draft]
  );
  const calculation = useMemo(
    () =>
      values &&
      articles &&
      calculate(input, {
        values,
        articles,
        today: todayInVienna(),
        maxAgeDays: priceMaxAgeDays,
      }),
    [input, values, articles, priceMaxAgeDays]
  );

  if (!values || !articles) {
    return (
      <QueryState
        query={values ? articlesQuery : valuesQuery}
        failed={t("Preise und Kalkulationswerte konnten nicht geladen werden.")}
      />
    );
  }

  const errors: Record<string, string | undefined> = {
    ...problem?.fields,
    ...typedErrors,
  };
  const set = (change: Partial<CalculationDraft>) =>
    setDraft((before) => ({ ...before, ...change }));
  const number = (field: keyof CalculationDraft["numbers"]) => ({
    numeric: true,
    value: draft.numbers[field],
    error: errors[field],
    onChange: (value: string) =>
      set({ numbers: { ...draft.numbers, [field]: value } }),
  });
  const withWork = draft.variant !== "materialOnly";
  const withMaterial = draft.variant !== "labourOnly";
  // Without other services it is about a plant, as ever.
  const hasPlant = !draft.services?.length || !!draft.plant;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title={t("Was wird angeboten?")}>
          <div className="flex flex-col gap-4">
            <Choice
              label={t("Was wird angeboten?")}
              options={t.all(OFFER_VARIANTS)}
              value={draft.variant}
              onChange={(variant: OfferVariant) => set({ variant })}
            />
            <ServiceChoice project={project} draft={draft} onChange={set} />
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <SelectField
                label={t("Kunde")}
                options={t.all(CUSTOMER_TYPES)}
                value={draft.customerType}
                onChange={(value) =>
                  set({ customerType: value as CustomerType })
                }
              />
              {hasPlant && (
                <>
                  <SelectField
                    label={t("Dachart")}
                    empty={t("Nicht bekannt")}
                    options={t.all(ROOF_TYPES)}
                    value={draft.roofType ?? ""}
                    onChange={(value) =>
                      set({
                        roofType: (value ||
                          null) as CalculationInput["roofType"],
                      })
                    }
                  />
                  <TextField
                    label={t("Größe der Anlage")}
                    unit="kWp"
                    {...number("kwp")}
                  />
                  <TextField
                    label={t("Zahl der Module")}
                    {...number("modules")}
                  />
                  {withWork && (
                    <SelectField
                      label={t("Wir montieren bis")}
                      empty={t("Keine Montage am Dach")}
                      className="sm:col-span-2"
                      options={t.all(
                        Object.fromEntries(
                          HANDOVER_LEVELS.map((level) => [
                            level,
                            HANDOVER_OPTIONS[level].label,
                          ])
                        )
                      )}
                      value={draft.handover ?? ""}
                      onChange={(value) =>
                        set({
                          handover: (value ||
                            null) as CalculationInput["handover"],
                        })
                      }
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </Card>

        {hasPlant && withMaterial && (
          <Card title={t("Material")}>
            <fieldset>
              <legend className="text-sm text-gray-900">
                {t("Wir liefern")}
              </legend>
              <div className="grid sm:grid-cols-2">
                {COMPONENTS.map((key) => (
                  <CheckField
                    key={key}
                    label={t(COMPONENT_LABELS[key])}
                    checked={draft.components.includes(key)}
                    onChange={(on) =>
                      set({
                        components: COMPONENTS.filter((entry) =>
                          entry === key ? on : draft.components.includes(entry)
                        ),
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
            <ArticleChoice
              chosen={draft.articles}
              articles={articles}
              roofType={draft.roofType}
              errorOf={(id) => errors[`articles.${id}`]}
              usualOf={(article) => usualQuantity(article, input)}
              onChange={(chosen) => set({ articles: chosen })}
            />
          </Card>
        )}

        {hasPlant && withWork && (
          <Card title={t("Aufpreise")}>
            {(Object.keys(SURCHARGES) as (keyof typeof SURCHARGES)[]).map(
              (key) => {
                const chosen = draft.surcharges.find(
                  (entry) => entry.key === key
                );
                return (
                  <div key={key}>
                    <CheckField
                      label={t(SURCHARGES[key].label)}
                      checked={!!chosen}
                      onChange={(on) =>
                        set({
                          surcharges: on
                            ? [...draft.surcharges, { key, metres: "" }]
                            : draft.surcharges.filter(
                                (entry) => entry.key !== key
                              ),
                        })
                      }
                    />
                    {chosen && SURCHARGES[key].needsLength && (
                      <TextField
                        label={t("Länge")}
                        className="mb-2 ml-8 max-w-[10rem]"
                        numeric
                        unit="m"
                        value={chosen.metres}
                        error={t(errors[`surcharges.${key}`])}
                        onChange={(metres) =>
                          set({
                            surcharges: draft.surcharges.map((entry) =>
                              entry.key === key ? { key, metres } : entry
                            ),
                          })
                        }
                      />
                    )}
                  </div>
                );
              }
            )}
            <h3 className="mb-1 mt-3 text-sm font-semibold text-gray-900">
              {t("Nach Aufwand geschätzt")}
            </h3>
            {(
              Object.keys(
                EFFORT_SURCHARGES
              ) as (keyof typeof EFFORT_SURCHARGES)[]
            ).map((key) => {
              const chosen = draft.effort.find((entry) => entry.key === key);
              return (
                <div key={key}>
                  <CheckField
                    label={t(EFFORT_SURCHARGES[key])}
                    checked={!!chosen}
                    onChange={(on) =>
                      set({
                        effort: on
                          ? [...draft.effort, { key, cents: "" }]
                          : draft.effort.filter((entry) => entry.key !== key),
                      })
                    }
                  />
                  {chosen && (
                    <TextField
                      label={t("Preis für den Kunden, netto")}
                      className="mb-2 ml-8 max-w-[14rem]"
                      numeric
                      unit="€"
                      value={chosen.cents}
                      error={t(errors[`effort.${key}`])}
                      onChange={(cents) =>
                        set({
                          effort: draft.effort.map((entry) =>
                            entry.key === key ? { key, cents } : entry
                          ),
                        })
                      }
                    />
                  )}
                </div>
              );
            })}
          </Card>
        )}

        {draft.services?.map((service) => (
          <ServiceFields
            key={service.key}
            service={service}
            read={input.services?.find(({ key }) => key === service.key)}
            values={values}
            articles={articles}
            variant={draft.variant}
            errors={errors}
            onChange={(next) =>
              set({
                services: draft.services?.map((entry) =>
                  entry.key === service.key ? next : entry
                ),
              })
            }
          />
        ))}

        {withWork && (
          <Card
            title={t(hasPlant ? "Elektro, Fahrt und Organisation" : "Fahrt")}
          >
            {hasPlant && (
              <>
                <CheckField
                  label={t(
                    "Elektroinstallation (AC) mit Einreichung und Prüfbefund"
                  )}
                  checked={draft.electrical}
                  onChange={(electrical) => set({ electrical })}
                />
                <CheckField
                  label={t("Lagerhaltung")}
                  checked={draft.storage}
                  onChange={(storage) => set({ storage })}
                />
                <CheckField
                  label={t("Projektmanagement")}
                  checked={draft.management}
                  onChange={(management) => set({ management })}
                />
              </>
            )}
            <div className="mt-2 grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <TextField
                label={t("Fahrt je Tag, hin und zurück")}
                unit="km"
                {...number("kmPerDay")}
              />
              <TextField label={t("Tage vor Ort")} {...number("days")} />
              <TextField label={t("Nächte")} {...number("nights")} />
              <TextField
                label={t("Personen, die übernachten")}
                {...number("nightPersons")}
              />
            </div>
          </Card>
        )}

        <Card title={t("Aufschläge")}>
          <p className="mb-3 text-sm text-gray-600">
            {t(
              "Leer: wie unter „Partner & Preise“ eingetragen. Für eine einzelne Zeile ändern Sie den Aufschlag später im Angebot."
            )}
          </p>
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {(Object.keys(OFFER_GROUPS) as OfferGroup[]).map((group) => (
              <TextField
                key={group}
                label={t(OFFER_GROUPS[group])}
                numeric
                unit="%"
                placeholder={numberText(
                  values.margins[draft.customerType][group]
                )}
                value={draft.margins[group] ?? ""}
                error={t(errors[`margins.${group}`])}
                onChange={(value) =>
                  set({ margins: { ...draft.margins, [group]: value } })
                }
              />
            ))}
          </div>
          <div className="mt-4">
            <TaxFields
              tax={draft.tax}
              error={t(errors.tax)}
              onChange={(tax) => set({ tax })}
            />
          </div>
        </Card>

        {withWork && (
          <Card title={t("Reicht der Preis?")}>
            <p className="mb-3 text-sm text-gray-600">
              {t("Sieht nur das Büro. Die Fahrt von oben wird mitgerechnet.")}
            </p>
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <TextField
                label={t("Geplante Stunden je Person")}
                unit="h"
                {...number("hours")}
              />
              <TextField label={t("Personen")} {...number("persons")} />
              <TextField
                label={t("Rechnungen von anderen, z. B. Kran")}
                numeric
                unit="€"
                value={draft.externalCents}
                error={t(errors.externalCents)}
                onChange={(externalCents) => set({ externalCents })}
              />
              {hasPlant && (
                <SelectField
                  label={t("Montagepartner")}
                  empty={t("Wir machen es selbst")}
                  options={t.all(PARTNER_SCOPES)}
                  value={draft.partnerScope ?? ""}
                  onChange={(value) =>
                    set({
                      partnerScope: (value ||
                        null) as CalculationInput["partnerScope"],
                    })
                  }
                />
              )}
            </div>
            {hasPlant &&
              draft.partnerScope &&
              values.partner.extras.map(({ label }) => (
                <CheckField
                  key={label}
                  label={label}
                  checked={draft.partnerExtras.includes(label)}
                  onChange={(on) =>
                    set({
                      partnerExtras: on
                        ? [...draft.partnerExtras, label]
                        : draft.partnerExtras.filter(
                            (entry) => entry !== label
                          ),
                    })
                  }
                />
              ))}
          </Card>
        )}
      </div>

      <div className="min-w-0 lg:sticky lg:top-[calc(8rem+var(--notice-height,0px))]">
        <Card title={t("Ergebnis")} highlight>
          {calculation && (
            <CalculationResult
              calculation={calculation}
              tax={input.tax}
              services={servicesOfInput(input)}
            />
          )}
          <ProblemText className="mt-3">
            {t(
              problem?.message ??
                (wasTried && Object.keys(typedErrors).length
                  ? "Bitte die markierten Felder prüfen."
                  : null)
            )}
          </ProblemText>
          <div className="mt-4 flex flex-wrap gap-2">
            <ActionButton
              variant="primary"
              isBusy={isBusy}
              onClick={() => {
                setWasTried(true);
                if (!Object.keys(typedErrors).length) onSubmit(bodyOf(draft));
              }}
            >
              {submitLabel}
            </ActionButton>
            <ActionButton variant="quiet" disabled={isBusy} onClick={onCancel}>
              {t("Abbrechen")}
            </ActionButton>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default CalculationForm;
