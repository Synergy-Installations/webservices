"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useT } from "../shared/language/useT";

/**
 * Says before saving who gets a mail, with the box „Kunden informieren“.
 * Nothing to say when the mails are switched off.
 */
export const InformCustomer = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  if (!isOn("bookingMails")) return null;
  return (
    <div className="mt-2 text-sm">
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-gray-900">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="h-5 w-5 shrink-0 accent-cyan-700"
        />
        {t("Kunden informieren")}
      </label>
      <p className="text-gray-600">
        {t(
          checked
            ? "Kunde, Montageteam und Büro bekommen eine E-Mail."
            : "Montageteam und Büro bekommen eine E-Mail, der Kunde nicht."
        )}
      </p>
    </div>
  );
};

/** It is saved, but a mail did not go out: somebody has to call. */
export const MAILS_FAILED =
  "Gespeichert, aber nicht jede E-Mail ist angekommen. Bitte geben Sie kurz selbst Bescheid.";

export default InformCustomer;
