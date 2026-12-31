"use client";

import {
  type Choices,
  choiceFor,
  HAS_APP_CHANNEL,
  MAIL_CHOICES,
  type MailChoice,
  type NoticeStandards,
  type Occasion,
  OCCASIONS,
  withChoice,
} from "@com.synergy/frontend-backend-dashboard/daily/notices";
import { CheckField, SelectField } from "../offers/fields";
import { useT } from "../shared/language/useT";

/** For each occasion: behind the bell, by mail, on the phone. */
export const OccasionList = ({
  occasions,
  choices,
  standards,
  onChange,
}: {
  occasions: readonly Occasion[];
  choices: Choices;
  /** What counts where nothing else is chosen. */
  standards?: NoticeStandards;
  onChange: (choices: Choices) => void;
}) => {
  const t = useT();
  return (
    <ul className="divide-y divide-gray-100">
      {occasions.map((occasion) => {
        const definition: { name: string; help?: string } = OCCASIONS[occasion];
        const { name, help } = definition;
        const choice = choiceFor(occasion, standards ?? { choices: {} }, {
          choices,
        });
        const set = (change: Parameters<typeof withChoice>[2]) =>
          onChange(withChoice(choices, occasion, change, standards));
        return (
          <li
            key={occasion}
            className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto_11rem] sm:items-center"
          >
            <div className="text-sm">
              <p className="font-medium text-gray-900">{t(name)}</p>
              {help && <p className="text-gray-600">{t(help)}</p>}
            </div>
            <div className="flex flex-wrap gap-x-4">
              <CheckField
                label={t("Glocke")}
                checked={choice.dashboard}
                onChange={(dashboard) => set({ dashboard })}
              />
              {HAS_APP_CHANNEL && (
                <CheckField
                  label={t("Handy")}
                  checked={choice.app}
                  onChange={(app) => set({ app })}
                />
              )}
            </div>
            <SelectField
              label={t(`E-Mail: ${name}`)}
              hideLabel
              options={t.all({
                now: t("E-Mail sofort"),
                collected: t("E-Mail gesammelt"),
                off: MAIL_CHOICES.off,
              })}
              value={choice.mail}
              onChange={(mail) => set({ mail: mail as MailChoice })}
            />
          </li>
        );
      })}
    </ul>
  );
};
