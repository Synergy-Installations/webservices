"use client";

import {
  type SignaturesView,
  useGetSigningQuery,
  useSignMutation,
} from "@com.synergy/frontend-backend-dashboard/api/signatures";
import {
  isDrawn,
  SIGNATURE_HINT,
  SIGNATURE_LIMITS,
  SIGNATURE_SIDES,
  type SignatureSide,
  type SignedKind,
  type Stroke,
} from "@com.synergy/frontend-backend-dashboard/documents/signatures";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { PenLine } from "lucide-react";
import { useState } from "react";
import { ActionButton, ProblemText, TextField } from "../offers/fields";
import { type Problem, problemOf } from "../offers/problem";
import { PhotoStrip } from "../orders/PhotoStrip";
import { DetailList } from "../shared/page/DetailList";
import { LoadState } from "./LoadState";
import { SignaturePad } from "./SignaturePad";
import { useT } from "../shared/language/useT";

type Drawn = Partial<Record<SignatureSide, Stroke[]>>;
type Names = Partial<Record<SignatureSide, string>>;

/**
 * First what is signed, word by word, then the names. The customer signs in
 * their own dashboard or on the phone somebody hands them.
 */
export const SignPanel = ({
  submitId,
  kind,
  itemId,
  onDone,
  onClose,
}: {
  submitId: string;
  kind: SignedKind;
  itemId: string;
  onDone: (result: SignaturesView) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const about = { submitId, kind, itemId };
  const { data, isFetching, error, refetch } = useGetSigningQuery(about, {
    refetchOnMountOrArgChange: true,
  });
  const [sign, signing] = useSignMutation();
  const [names, setNames] = useState<Names>({});
  const [drawn, setDrawn] = useState<Drawn>({});
  const [place, setPlace] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  if (error && !data) {
    return (
      <div className="space-y-3">
        <ProblemText>{t(problemOf(error).message)}</ProblemText>
        <ActionButton onClick={onClose}>{t("Zurück")}</ActionButton>
      </div>
    );
  }
  if (!data) {
    return <LoadState isLoading={isFetching} onRetry={() => refetch()} />;
  }
  const view = data.data;
  const nameOf = (side: SignatureSide) => names[side] ?? view.names[side] ?? "";
  const shownPlace = place ?? view.place;
  const isComplete =
    !!shownPlace.trim() &&
    view.sides.every(
      (side) => nameOf(side).trim() && isDrawn(drawn[side] ?? [])
    );

  const save = async () => {
    setProblem(null);
    const result = await sign({
      ...about,
      hash: view.hash,
      place: shownPlace,
      signatures: view.sides.map((side) => ({
        side,
        name: nameOf(side),
        strokes: drawn[side] ?? [],
      })),
    });
    if ("error" in result) {
      setProblem(problemOf(result.error));
      // Perhaps the content changed; what is drawn stays.
      refetch();
      return;
    }
    onDone(result.data.data);
  };

  return (
    <div className="space-y-5">
      <section aria-label={t("Das wird unterschrieben")} className="space-y-4">
        <h3 className="text-lg font-semibold text-gray-900">
          {view.content.title}
        </h3>
        <DetailList
          rows={view.content.facts.map(([label, value]) => ({ label, value }))}
        />
        {view.content.parts.map((part) => (
          <div key={part.title} className="space-y-1">
            <h4 className="text-sm font-semibold text-gray-900">
              {part.title}
            </h4>
            <p className="whitespace-pre-line break-words text-sm text-gray-800">
              {part.text}
            </p>
            <PhotoStrip
              submitId={submitId}
              photos={part.photos}
              urlOf={(filePath) =>
                orderFileUrl({
                  submitId,
                  kind: kind === "acceptance" ? "acceptance" : "extra",
                  itemId,
                  filePath,
                })
              }
            />
          </div>
        ))}
      </section>
      <section aria-label={t("Unterschriften")} className="space-y-5">
        <p className="whitespace-pre-line border-t border-gray-200 pt-4 font-medium text-gray-900">
          {view.content.statement}
        </p>
        <TextField
          label={t("Ort")}
          value={shownPlace}
          maxLength={SIGNATURE_LIMITS.place}
          error={problem?.fields.place}
          onChange={setPlace}
        />
        <div className="grid gap-5 lg:grid-cols-2">
          {view.sides.map((side) => (
            <div key={side} className="space-y-2">
              <TextField
                label={t(
                  view.sides.length > 1
                    ? `Name (${SIGNATURE_SIDES[side]})`
                    : "Ihr Name"
                )}
                value={nameOf(side)}
                maxLength={SIGNATURE_LIMITS.name}
                error={t(problem?.fields[side])}
                onChange={(name) =>
                  setNames((before) => ({ ...before, [side]: name }))
                }
              />
              <SignaturePad
                label={t(`Unterschrift ${SIGNATURE_SIDES[side]}`)}
                strokes={drawn[side] ?? []}
                disabled={signing.isLoading}
                hasError={!!problem?.fields[side]}
                onChange={(strokes) =>
                  setDrawn((before) => ({ ...before, [side]: strokes }))
                }
              />
            </div>
          ))}
        </div>
        <p className="text-sm text-gray-600">
          {t(`${SIGNATURE_HINT} Danach lässt sich nichts mehr ändern.`)}
        </p>
        <ProblemText>{t(problem?.message)}</ProblemText>
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton
            variant="primary"
            icon={PenLine}
            isBusy={signing.isLoading}
            disabled={!isComplete}
            onClick={save}
          >
            {t("Verbindlich unterschreiben")}
          </ActionButton>
          <ActionButton disabled={signing.isLoading} onClick={onClose}>
            {t("Zurück")}
          </ActionButton>
        </div>
      </section>
    </div>
  );
};

export default SignPanel;
