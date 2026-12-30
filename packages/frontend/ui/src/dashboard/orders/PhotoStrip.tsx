"use client";

import { Camera, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { storedFileUrl, UploadedPhoto, uploadPhoto } from "./photoUpload";

/**
 * Small photos in a row and „Foto hinzufügen“, which opens the camera or the
 * pictures of the phone. `onAdd` stores an uploaded photo and says whether
 * that worked.
 */
export const PhotoStrip = ({
  submitId,
  stepId,
  photos,
  onAdd,
  onRemove,
  storageZone,
  label = "Foto hinzufügen",
  compact = false,
}: {
  submitId: string;
  stepId?: string;
  photos: readonly { name: string; filePath: string }[];
  onAdd?: (photo: UploadedPhoto) => Promise<boolean>;
  onRemove?: (filePath: string) => void;
  storageZone: string | undefined;
  label?: string;
  /** A quiet button, for a photo inside a list. */
  compact?: boolean;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [left, setLeft] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);

  const add = async (files: File[]) => {
    if (!onAdd || !files.length) return;
    setHasFailed(false);
    setLeft(files.length);
    // One after the other: on site the connection is often weak.
    for (const file of files) {
      try {
        const photo = await uploadPhoto({ submitId, stepId, file });
        if (!(await onAdd(photo))) setHasFailed(true);
      } catch {
        setHasFailed(true);
      }
      setLeft((count) => count - 1);
    }
  };

  if (!photos.length && !onAdd) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {photos.map((photo) => (
        <span key={photo.filePath} className="relative">
          <a
            href={storedFileUrl(storageZone, photo.filePath)}
            target="_blank"
            rel="noreferrer"
            className={`block rounded-lg ${focusRing}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={storedFileUrl(storageZone, photo.filePath)}
              alt={`Foto ${photo.name}`}
              loading="lazy"
              className="h-16 w-16 rounded-lg border border-gray-200 bg-gray-100 object-cover"
            />
          </a>
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(photo.filePath)}
              className={`absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 shadow-sm hover:text-red-700 ${focusRing}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Foto {photo.name} entfernen</span>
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
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              add(files);
            }}
          />
          <button
            type="button"
            disabled={left > 0}
            onClick={() => input.current?.click()}
            className={buttonClasses(compact ? "quiet" : "secondary")}
          >
            {left > 0 ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4" aria-hidden="true" />
            )}
            {left > 0 ? "Wird hochgeladen…" : label}
          </button>
        </>
      )}
      {hasFailed && (
        <p role="alert" className="w-full text-sm text-red-700">
          Nicht jedes Foto kam an. Bitte noch einmal versuchen.
        </p>
      )}
    </div>
  );
};

export default PhotoStrip;
