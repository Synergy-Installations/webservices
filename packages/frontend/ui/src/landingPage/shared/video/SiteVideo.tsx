"use client";

import { useState } from "react";

export interface SiteVideoProps {
  src: string;
  /** Standbild, solange das Video lädt oder falls es nicht abspielbar ist. */
  poster: string;
  label: string;
  className?: string;
}

/**
 * Kurzes, stummes Baustellenvideo in Endlosschleife (lädt erst, wenn es ins
 * Bild kommt). Kann das Video nicht geladen werden, bleibt das Standbild.
 */
export const SiteVideo = ({
  src,
  poster,
  label,
  className = "",
}: SiteVideoProps) => {
  const [failed, setFailed] = useState(false);
  return (
    <figure
      className={`relative overflow-hidden rounded-3xl bg-synergy-dark-grey shadow-lg ${className}`}
    >
      {failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt={label} className="h-full w-full object-cover" />
      ) : (
        <video
          className="h-full w-full object-cover"
          src={src}
          poster={poster}
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          aria-label={label}
          onError={() => setFailed(true)}
        />
      )}
    </figure>
  );
};

export default SiteVideo;
