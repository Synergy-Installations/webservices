"use client";

import { OCCASION_KEYS } from "@com.synergy/frontend-backend-dashboard/daily/notices";
import { useSetupDraft } from "../builder/useSetupDraft";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { Card } from "../shared/page/Card";
import { OccasionList } from "./OccasionList";
import { useT } from "../shared/language/useT";

/** What people of the company start with; each can change it for themselves. */
export const NoticeStandards = () => {
  const t = useT();
  const draft = useSetupDraft("notices");
  const { value } = draft;
  return (
    <Card title={t("Womit Ihre Leute beginnen")}>
      {!value ? (
        <SettingsLoading query={draft.query} />
      ) : (
        <>
          <p className="text-sm text-gray-600">
            {t(
              "Jede Person kann es unter „Persönliche Einstellungen“ für sich ändern. E-Mails an die Büro-Adresse, an Händler und zu Terminen kommen immer. Uhrzeit der gesammelten E-Mails: unter „Funktionen“."
            )}
          </p>
          <OccasionList
            occasions={OCCASION_KEYS}
            choices={value.choices}
            onChange={(choices) => draft.change({ choices })}
          />
          <SaveRow {...draft.row} />
        </>
      )}
    </Card>
  );
};

export default NoticeStandards;
