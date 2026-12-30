"use client";

import { Plus, Store } from "lucide-react";
import { useMemo, useState } from "react";
import {
  useCreateMaterialRequestsMutation,
  useGetMaterialRequestsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/offer";
import {
  StoredPartner,
  useGetPartnersQuery,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  GOODS_GROUPS,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  compareAnswers,
  MaterialRequest,
  RequestLine,
} from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import { REQUEST_CHANNELS } from "@com.synergy/frontend-backend-dashboard/material/partner";
import {
  Offer,
  offerName,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { numberText } from "./calculationDraft";
import {
  ActionButton,
  CheckField,
  Choice,
  ProblemText,
  QueryState,
} from "./fields";
import { problemOf } from "./problem";
import { RequestCard } from "./RequestCard";
import { linesOfMaterial, linesOfOffer } from "./requestLines";

/** „Preise bei Händlern“: ask several dealers and compare what they say. */
export const MaterialRequests = ({
  submitId,
  offer,
}: {
  submitId: string;
  offer: Offer | null;
}) => {
  const { canManageOffers } = useAccess();
  const query = useGetMaterialRequestsQuery({ submitId });
  const data = query.data?.data;
  const [isAsking, setIsAsking] = useState(false);

  return (
    <Card title="Preise bei Händlern" icon={Store}>
      {!data ? (
        <QueryState
          query={query}
          failed="Die Preisanfragen konnten nicht geladen werden."
        />
      ) : (
        <div className="flex flex-col gap-5">
          {!data.requests.length && !isAsking && (
            <p className="text-sm text-gray-600">
              Material bei mehreren Händlern anfragen und die Antworten als
              Einkaufspreise eintragen. Den Namen des Kunden erfährt niemand.
            </p>
          )}
          {data.requests.map((request) => (
            <RequestCard
              key={request._id}
              submitId={submitId}
              request={request}
              place={data.place}
            />
          ))}
          <Comparison requests={data.requests} />
          {canManageOffers &&
            (isAsking ? (
              <NewRequests
                submitId={submitId}
                offer={offer}
                material={data.material}
                onClose={() => setIsAsking(false)}
              />
            ) : (
              <div>
                <ActionButton icon={Plus} onClick={() => setIsAsking(true)}>
                  Händler anfragen
                </ActionButton>
              </div>
            ))}
        </div>
      )}
    </Card>
  );
};

const Comparison = ({ requests }: { requests: readonly MaterialRequest[] }) => {
  // One answer alone stands with its request.
  if (requests.filter(({ answer }) => answer).length < 2) return null;
  return (
    <section aria-label="Vergleich">
      <h3 className="mb-1 text-sm font-semibold text-gray-900">
        Antworten im Vergleich
      </h3>
      <ul className="divide-y divide-gray-100 text-sm">
        {compareAnswers(requests).map(({ line, offers, bestRequestId }) => (
          <li key={line.id} className="py-2">
            <p className="break-words text-gray-900">
              {line.name}{" "}
              <span className="text-gray-600">
                ({numberText(line.quantity)} {UNITS[line.unit]})
              </span>
            </p>
            <p className="flex flex-wrap gap-x-4 text-gray-600">
              {offers.map(({ requestId, partnerName, cents }) => (
                <span
                  key={requestId}
                  className={
                    requestId === bestRequestId
                      ? "font-semibold text-green-800"
                      : ""
                  }
                >
                  {partnerName}: {formatCents(cents)}
                  {requestId === bestRequestId && " (am günstigsten)"}
                </span>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Which lines, which dealers: one draft for each of them. */
const NewRequests = ({
  submitId,
  offer,
  material,
  onClose,
}: {
  submitId: string;
  offer: Offer | null;
  material: Parameters<typeof linesOfMaterial>[0];
  onClose: () => void;
}) => {
  const sources = useMemo(
    () => ({ offer: linesOfOffer(offer), material: linesOfMaterial(material) }),
    [offer, material]
  );
  const [from, setFrom] = useState<"offer" | "material">(
    sources.offer.length ? "offer" : "material"
  );
  const lines = sources[from];
  const partnersQuery = useGetPartnersQuery();
  const partners = (partnersQuery.data?.data ?? []).filter(
    ({ active }) => active
  );
  const [left, setLeft] = useState<string[]>([]);
  const [partnerIds, setPartnerIds] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [create, { isLoading }] = useCreateMaterialRequestsMutation();
  const chosen = lines.filter(({ id }) => !left.includes(id));

  const submit = async () => {
    setProblem(null);
    const result = await create({ submitId, lines: chosen, partnerIds });
    if ("error" in result) setProblem(problemOf(result.error).message);
    else onClose();
  };

  if (!lines.length) {
    return (
      <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-900">
        <p>
          Es gibt noch kein Material zum Anfragen. Legen Sie zuerst ein Angebot
          mit Material an, auch wenn die Preise noch fehlen.
        </p>
        <ActionButton variant="quiet" className="mt-2" onClick={onClose}>
          Zurück
        </ActionButton>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-gray-50 p-3 sm:p-4">
      {sources.offer.length > 0 && sources.material.length > 0 && (
        <Choice
          label="Woher kommen die Zeilen?"
          options={{
            offer: offer ? `Aus ${offerName(offer)}` : "Aus dem Angebot",
            material: "Aus der Stückliste",
          }}
          value={from}
          onChange={(next) => {
            setFrom(next);
            setLeft([]);
          }}
        />
      )}
      <fieldset>
        <legend className="text-sm font-semibold text-gray-900">
          Was wird gebraucht?
        </legend>
        {lines.map((line: RequestLine) => (
          <CheckField
            key={line.id}
            label={line.name}
            help={`${numberText(line.quantity)} ${UNITS[line.unit]}`}
            checked={!left.includes(line.id)}
            onChange={(on) =>
              setLeft((before) =>
                on
                  ? before.filter((id) => id !== line.id)
                  : [...before, line.id]
              )
            }
          />
        ))}
      </fieldset>
      <fieldset>
        <legend className="text-sm font-semibold text-gray-900">
          Wen fragen?
        </legend>
        {!partnersQuery.data ? (
          <QueryState
            query={partnersQuery}
            failed="Die Händler konnten nicht geladen werden."
          />
        ) : partners.length ? (
          partners.map((partner: StoredPartner) => (
            <CheckField
              key={partner._id}
              label={partner.name}
              help={[
                REQUEST_CHANNELS[partner.requestChannel],
                ...partner.goodsGroups.map((group) => GOODS_GROUPS[group]),
              ].join(", ")}
              checked={partnerIds.includes(partner._id)}
              onChange={(on) =>
                setPartnerIds((before) =>
                  on
                    ? [...before, partner._id]
                    : before.filter((id) => id !== partner._id)
                )
              }
            />
          ))
        ) : (
          <p className="mt-1 text-sm text-gray-900">
            Es gibt noch keine Händler. Sie werden unter{" "}
            <Link href="/dashboard/partner" className={linkClasses}>
              Partner & Preise
            </Link>{" "}
            angelegt.
          </p>
        )}
      </fieldset>
      <ProblemText>{problem}</ProblemText>
      <div className="flex flex-wrap gap-2">
        <ActionButton
          variant="primary"
          isBusy={isLoading}
          disabled={!chosen.length || !partnerIds.length}
          onClick={submit}
        >
          {partnerIds.length > 1
            ? `${partnerIds.length} Entwürfe schreiben`
            : "Entwurf schreiben"}
        </ActionButton>
        <ActionButton variant="quiet" disabled={isLoading} onClick={onClose}>
          Abbrechen
        </ActionButton>
      </div>
    </div>
  );
};

export default MaterialRequests;
