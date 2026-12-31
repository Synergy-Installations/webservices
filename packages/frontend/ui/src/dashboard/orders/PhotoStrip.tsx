"use client";

import { Camera, ImageOff, Images, Loader2, X } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import type { PhotoPurpose } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { appInfo } from "../../app/app";
import { useInApp } from "../../app/useInApp";
import { FileImage } from "../shared/files/FileImage";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { type UploadedPhoto, uploadPhoto } from "./photoUpload";
import { useT } from "../shared/language/useT";

const THUMBNAIL =
  "h-16 w-16 rounded-lg border border-gray-200 bg-gray-100 object-cover";

/**
 * Small photos in a row and „Foto hinzufügen“, which opens the camera or the
 * pictures of the phone. `onAdd` stores an uploaded photo and says whether
 * that worked.
 */
export const PhotoStrip = ({
  submitId,
  stepId,
  photos,
  urlOf,
  purpose = "work",
  onAdd,
  onRemove,
  label = "Foto hinzufügen",
  compact = false,
}: {
  submitId: string;
  stepId?: string;
  photos: readonly { name: string; filePath: string }[];
  /** Address of a stored photo (`orderFileUrl`). */
  urlOf: (filePath: string) => string;
  purpose?: PhotoPurpose;
  onAdd?: (photo: UploadedPhoto) => Promise<boolean>;
  onRemove?: (filePath: string) => void;
  label?: string;
  /** A quiet button, for a photo inside a list. */
  compact?: boolean;
}) => {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  // Android offers only the pictures when an app asks for several files.
  const hasOwnCamera = useInApp() && appInfo()?.platform === "android";
  const [left, setLeft] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);
  // A photo that is not saved with its entry yet can only be shown from here.
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const previewUrls = useRef<string[]>([]);
  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const add = async (files: File[]) => {
    if (!onAdd || !files.length) return;
    setHasFailed(false);
    setLeft(files.length);
    // One after the other: on site the connection is often weak.
    for (const file of files) {
      try {
        const photo = await uploadPhoto({
          submitId,
          stepId,
          purpose,
          file,
        });
        const preview = URL.createObjectURL(file);
        previewUrls.current.push(preview);
        setPreviews((before) => ({ ...before, [photo.filePath]: preview }));
        if (!(await onAdd(photo))) setHasFailed(true);
      } catch {
        setHasFailed(true);
      }
      setLeft((count) => count - 1);
    }
  };

  const addChosen = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    add(files);
  };

  if (!photos.length && !onAdd) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {photos.map((photo) => (
        <span key={photo.filePath} className="relative">
          <a
            href={previews[photo.filePath] ?? urlOf(photo.filePath)}
            aria-label={t(`Foto ${photo.name} ansehen`)}
            target="_blank"
            rel="noreferrer"
            className={`block rounded-lg ${focusRing}`}
          >
            <FileImage
              file={previews[photo.filePath] ?? urlOf(photo.filePath)}
              className={THUMBNAIL}
              fallback={
                <span
                  className={`flex items-center justify-center ${THUMBNAIL}`}
                >
                  <ImageOff
                    className="h-5 w-5 text-gray-400"
                    aria-hidden="true"
                  />
                </span>
              }
            />
          </a>
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(photo.filePath)}
              className={`absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 shadow-sm hover:text-red-700 ${focusRing}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">
                {t(`Foto ${photo.name} entfernen`)}
              </span>
            </button>
          )}
        </span>
      ))}
      {onAdd && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={addChosen}
          />
          {hasOwnCamera && (
            <>
              <input
                ref={camera}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={addChosen}
              />
              <button
                type="button"
                disabled={left > 0}
                onClick={() => camera.current?.click()}
                className={buttonClasses(compact ? "quiet" : "secondary")}
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                {t("Foto aufnehmen")}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={left > 0}
            onClick={() => input.current?.click()}
            className={buttonClasses(compact ? "quiet" : "secondary")}
          >
            {left > 0 ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : hasOwnCamera ? (
              <Images className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4" aria-hidden="true" />
            )}
            {left > 0 ? t("Wird hochgeladen…") : label}
          </button>
        </>
      )}
      {hasFailed && (
        <p role="alert" className="w-full text-sm text-red-700">
          {t("Nicht jedes Foto kam an. Bitte noch einmal versuchen.")}
        </p>
      )}
    </div>
  );
};

export default PhotoStrip;
