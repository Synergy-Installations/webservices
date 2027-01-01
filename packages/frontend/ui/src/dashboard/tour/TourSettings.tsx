"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { useGetTourPeopleQuery } from "@com.synergy/frontend-backend-dashboard/api/tour";
import {
  TOUR_CHAPTERS,
  type TourChapter,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import {
  mayHide,
  WELCOME_MAX,
} from "@com.synergy/frontend-backend-dashboard/tour/setup";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useSetupDraft } from "../builder/useSetupDraft";
import { CheckField, QueryState, TextField } from "../offers/fields";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { Card } from "../shared/page/Card";
import { useT } from "../shared/language/useT";

/** Who is through: yes or no. How far or when, nobody sees. */
const PeopleCard = () => {
  const t = useT();
  const query = useGetTourPeopleQuery();
  const data = query.data?.data;
  // Switched off under „Funktionen“.
  if (data && !data.people) return null;
  return (
    <Card title={t("Wer ihn gemacht hat")}>
      <p className="mb-2 max-w-prose text-sm text-gray-600">
        {t(
          "Sie sehen nur, ob jemand fertig ist. Wer das nicht sehen will, schaltet es unter „Funktionen“ beim Rundgang aus."
        )}
      </p>
      {!data?.people ? (
        <QueryState
          query={query}
          failed={t("Die Liste konnte nicht geladen werden.")}
        />
      ) : !data.people.length ? (
        <p className="text-sm text-gray-700">
          {t("Hier arbeitet noch niemand mit.")}
        </p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {data.people.map(({ _id, name, isDone }) => (
            <li
              key={_id}
              className="flex min-h-[44px] items-center gap-3 py-2 text-sm"
            >
              {isDone ? (
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-green-700"
                  aria-hidden="true"
                />
              ) : (
                <Circle
                  className="h-5 w-5 shrink-0 text-gray-400"
                  aria-hidden="true"
                />
              )}
              <span className="min-w-0 flex-1 break-words text-gray-900">
                {name}
              </span>
              <span className="text-gray-600">
                {t(isDone ? "Fertig" : "Noch nicht")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

const OFFICE = ["admin", "office"];
const OUTSIDE = ["crew", "guest"];

/** Who sees a chapter: two of them have the same name otherwise. */
const AUDIENCES = ["Büro", "Montageteam und Subfirmen", "Kunden", "Alle"];
const audienceOf = ({ kinds }: TourChapter): string => {
  const isOnly = (group: readonly string[]) =>
    kinds.every((kind) => group.includes(kind));
  if (isOnly(OFFICE)) return AUDIENCES[0];
  if (isOnly(OUTSIDE)) return AUDIENCES[1];
  return AUDIENCES[isOnly(["customer"]) ? 2 : 3];
};

/** „Einstellungen“ → „Rundgang“ */
export const TourSettings = () => {
  const t = useT();
  const draft = useSetupDraft("tour");
  const { isOn } = useFeatures();
  const { value, errors } = draft;
  const chapters = TOUR_CHAPTERS.filter(
    ({ key, feature }) => mayHide(key) && (!feature || isOn(feature))
  );
  return (
    <div className="flex flex-col gap-5">
      <Card title={t("Begrüßung und Kapitel")}>
        {!value ? (
          <SettingsLoading query={draft.query} />
        ) : (
          <>
            <TextField
              label={t("Ihr Wort zur Begrüßung (freiwillig)")}
              placeholder={t(
                "z. B. Schön, dass Sie da sind! Bei Fragen hilft das Büro."
              )}
              rows={3}
              maxLength={WELCOME_MAX}
              error={t(errors.welcome ?? null) ?? undefined}
              value={value.welcome}
              onChange={(welcome) => draft.change({ ...value, welcome })}
            />
            <fieldset className="mt-4">
              <legend className="text-sm font-medium text-gray-900">
                {t("Diese Kapitel zeigen")}
              </legend>
              <p className="mb-1 mt-1 max-w-prose text-sm text-gray-600">
                {t(
                  "Jede Person sieht davon nur, was sie auch benutzen darf. Kapitel zu ausgeschalteten Funktionen kommen von selbst nicht vor."
                )}
              </p>
              {AUDIENCES.map((audience) => (
                <div key={audience} role="group" aria-label={t(audience)}>
                  <p className="mt-3 text-sm font-semibold text-gray-900">
                    {t(audience)}
                  </p>
                  {chapters
                    .filter((chapter) => audienceOf(chapter) === audience)
                    .map(({ key, title, short }) => (
                      <CheckField
                        key={key}
                        label={`${t(title)}: ${t(short)}`}
                        checked={!value.hidden.includes(key)}
                        onChange={(isShown) =>
                          draft.change({
                            ...value,
                            hidden: isShown
                              ? value.hidden.filter((entry) => entry !== key)
                              : [...value.hidden, key],
                          })
                        }
                      />
                    ))}
                </div>
              ))}
            </fieldset>
            <SaveRow {...draft.row} />
          </>
        )}
      </Card>
      <PeopleCard />
    </div>
  );
};

export default TourSettings;
