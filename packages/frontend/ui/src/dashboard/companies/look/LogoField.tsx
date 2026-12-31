"use client";

import { ImageIcon, Trash2, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import { MAX_LOGO_BYTES } from "@com.synergy/frontend-backend-dashboard/companies/logoAddress";
import { ActionButton, ProblemText } from "../../offers/fields";
import { useT } from "../../shared/language/useT";

/**
 * The logo with „Hochladen“ and „Entfernen“; both count at once. What the
 * file really is, the server finds out.
 */
export const LogoField = ({
  src,
  isBusy,
  problem,
  onPick,
  onRemove,
}: {
  /** Address of the logo; null without one. */
  src: string | null;
  isBusy: boolean;
  problem: string | null;
  onPick: (file: File) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const textId = useId();
  const [isTooBig, setIsTooBig] = useState(false);
  const limit = `${MAX_LOGO_BYTES / 1000} KB`;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex h-24 w-full items-center justify-center rounded-lg border border-gray-200 bg-white p-3 sm:w-48">
        {src ? (
          <img
            src={src}
            alt={t("Ihr Logo")}
            className="max-h-full max-w-full"
          />
        ) : (
          <ImageIcon className="h-8 w-8 text-gray-300" aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0">
        <input
          ref={input}
          type="file"
          accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
          aria-label={t("Logo auswählen")}
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file again is a new try.
            event.target.value = "";
            if (!file) return;
            setIsTooBig(file.size > MAX_LOGO_BYTES);
            if (file.size <= MAX_LOGO_BYTES) onPick(file);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <ActionButton
            icon={Upload}
            isBusy={isBusy}
            onClick={() => input.current?.click()}
          >
            {t(src ? "Anderes Logo" : "Logo hochladen")}
          </ActionButton>
          {src && (
            <ActionButton
              variant="quiet"
              icon={Trash2}
              disabled={isBusy}
              onClick={onRemove}
            >
              {t("Entfernen")}
            </ActionButton>
          )}
        </div>
        <p id={textId} className="mt-2 text-sm text-gray-600">
          {t(
            `PNG, JPG oder SVG, höchstens ${limit}. In E-Mails erscheint nur PNG oder JPG.`
          )}
        </p>
        <ProblemText className="mt-1">
          {isTooBig
            ? t(`Die Datei ist zu groß. Bitte höchstens ${limit}.`)
            : problem}
        </ProblemText>
      </div>
    </div>
  );
};

export default LogoField;
