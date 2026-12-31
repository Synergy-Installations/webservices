"use client";

import { useSavePersonalProfileMutation } from "@com.synergy/frontend-backend-dashboard/api/personal";
import { LANGUAGES } from "@com.synergy/frontend-backend-dashboard/portal/personal";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useOpenInLanguage } from "./ownLanguage";
import { useLanguage } from "./useT";

/** „English“ on German pages, „Deutsch“ on English ones. */
export const LanguageSwitch = ({
  className,
  onSwitch,
}: {
  className: string;
  onSwitch: () => void;
}) => {
  const other = useLanguage() === "de" ? "en" : "de";
  const { isOn } = useFeatures();
  const [save] = useSavePersonalProfileMutation();
  const openInLanguage = useOpenInLanguage();
  return (
    <button
      type="button"
      lang={other}
      className={className}
      onClick={() => {
        onSwitch();
        // Remembered like in „Persönliche Einstellungen“. The page changes
        // either way.
        if (isOn("personalProfile")) save({ language: other });
        openInLanguage(other);
      }}
    >
      {LANGUAGES[other]}
    </button>
  );
};
