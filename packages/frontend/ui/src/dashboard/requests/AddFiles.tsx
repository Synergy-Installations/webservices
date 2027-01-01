"use client";

import { Camera, FileUp, Images } from "lucide-react";
import { type ChangeEvent, useRef } from "react";
import { appInfo } from "../../app/app";
import { useInApp } from "../../app/useInApp";
import { ActionButton } from "../offers/fields";
import { useT } from "../shared/language/useT";

/** „Foto aufnehmen“ and „Aus der Galerie“, or one button for documents. */
export const AddFiles = ({
  isPhoto,
  hasSome,
  disabled,
  onFiles,
}: {
  isPhoto: boolean;
  hasSome: boolean;
  disabled: boolean;
  onFiles: (files: File[]) => void;
}) => {
  const t = useT();
  const files = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  // Android offers only the pictures when an app asks for several files.
  const hasOwnCamera =
    useInApp() && appInfo()?.platform === "android" && isPhoto;
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (chosen.length) onFiles(chosen);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <input
        ref={files}
        type="file"
        multiple
        accept={isPhoto ? "image/*" : undefined}
        className="hidden"
        onChange={choose}
      />
      {hasOwnCamera && (
        <>
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={choose}
          />
          <ActionButton
            icon={Camera}
            variant={hasSome ? "secondary" : "primary"}
            disabled={disabled}
            onClick={() => camera.current?.click()}
          >
            {t("Foto aufnehmen")}
          </ActionButton>
        </>
      )}
      <ActionButton
        icon={hasOwnCamera ? Images : isPhoto ? Camera : FileUp}
        variant={hasSome || hasOwnCamera ? "secondary" : "primary"}
        disabled={disabled}
        onClick={() => files.current?.click()}
      >
        {t(
          isPhoto
            ? hasSome
              ? "Weiteres Foto"
              : "Foto hinzufügen"
            : hasSome
              ? "Weitere Datei"
              : "Datei hinzufügen"
        )}
      </ActionButton>
    </div>
  );
};

export default AddFiles;
