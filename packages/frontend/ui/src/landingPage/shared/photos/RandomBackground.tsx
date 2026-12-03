"use client";

import { useEffect, useState } from "react";

/**
 * Echte Montage- und Projektfotos, die bei jedem Seitenaufruf zufällig
 * wechseln (wie die Heldenbilder). Neue Fotos: unter /brand/projekte/
 * ablegen und hier in die passende Liste eintragen.
 */
export const PHOTO_POOLS = {
  /** Breite Fotos für große Hintergründe (z. B. Leistungs-Seite oben). */
  hero: [
    { src: "/brand/projekte/leistungen-hero.webp", pos: "50% 50%" },
    { src: "/brand/projekte/hero-02.webp", pos: "50% 50%" },
    { src: "/brand/projekte/hero-03.webp", pos: "50% 50%" },
    { src: "/brand/projekte/hero-04.webp", pos: "50% 50%" },
    { src: "/brand/projekte/hero-05.webp", pos: "50% 50%" },
  ],
  /** Fotos für die Box „Leistungen“ auf der Startseite. */
  homeServices: [
    { src: "/brand/projekte/startseite-leistungen.webp", pos: "50% 20%" },
    { src: "/brand/projekte/box-01.webp", pos: "50% 50%" },
    { src: "/brand/projekte/box-02.webp", pos: "50% 50%" },
    { src: "/brand/projekte/box-03.webp", pos: "50% 50%" },
    { src: "/brand/projekte/box-04.webp", pos: "50% 50%" },
  ],
  /** Fotos für die Box „Für wen wir arbeiten“ auf der Startseite. */
  homeAudience: [
    { src: "/brand/projekte/startseite-zielgruppen.webp", pos: "50% 45%" },
    { src: "/brand/projekte/zielgruppen-01.webp", pos: "50% 55%" },
    { src: "/brand/projekte/zielgruppen-02.webp", pos: "50% 40%" },
    { src: "/brand/projekte/zielgruppen-04.webp", pos: "50% 50%" },
  ],
  /*
   * Jedes Foto nur EINMAL auf der Website verwenden: Galerie-Bilder
   * (galerie-*.webp) und Titelbilder einzelner Seiten hier nicht eintragen.
   */
} as const;

export type PhotoPool = keyof typeof PHOTO_POOLS;

/**
 * Wählt nach dem Laden zufällig ein Foto aus der Liste und meldet es erst,
 * wenn es fertig geladen ist (so entsteht kein leeres Feld).
 */
const useRandomPhoto = (pool: PhotoPool) => {
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    const i = Math.floor(Math.random() * PHOTO_POOLS[pool].length);
    if (i === 0) return; // erstes Foto ist schon sichtbar
    const img = new window.Image();
    img.onload = () => setIndex(i);
    img.src = PHOTO_POOLS[pool][i].src;
  }, [pool]);
  return index === null ? null : PHOTO_POOLS[pool][index];
};

/**
 * Einzelnes Foto, das je Seitenaufruf wechselt. Das erste Foto der Liste ist
 * sofort sichtbar; ein zufällig gewähltes anderes blendet darüber weich ein.
 */
export const RandomPhoto = ({
  pool,
  alt,
  className = "",
}: {
  pool: PhotoPool;
  alt: string;
  className?: string;
}) => {
  const first = PHOTO_POOLS[pool][0];
  const photo = useRandomPhoto(pool);
  // Neues Foto erst unsichtbar einsetzen, dann im nächsten Bild einblenden
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!photo) return;
    const id = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(id);
  }, [photo]);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={first.src}
        alt={photo ? "" : alt}
        style={{ objectPosition: first.pos }}
        className={className}
      />
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo.src}
          alt={alt}
          style={{ objectPosition: photo.pos }}
          className={`transition-opacity duration-500 ${shown ? "opacity-100" : "opacity-0"} ${className}`}
        />
      ) : null}
    </>
  );
};

/** Hintergrundfoto mit dunkler Abdunkelung für Bereiche mit weißer Schrift. */
export const RandomBackground = ({ pool }: { pool: PhotoPool }) => (
  <div className="absolute inset-0 bg-synergy-dark-grey" aria-hidden="true">
    <RandomPhoto
      pool={pool}
      alt=""
      className="absolute inset-0 h-full w-full object-cover"
    />
    <div className="absolute inset-0 bg-black/60" />
  </div>
);

export default RandomBackground;
