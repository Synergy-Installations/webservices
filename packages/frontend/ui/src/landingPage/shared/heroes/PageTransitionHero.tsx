"use client";

import { useEffect, useState } from "react";
import AiLabel from "../ai/AiLabel";

/**
 * Alle Heldenbilder aus dem Ordner „Heldenbilder & Digiversum webseite“
 * (als kleine Web-Bilder unter /brand/helden/zufall/01.webp … 29.webp).
 * Neue Bilder: Datei dazulegen und die Anzahl hier erhöhen.
 */
const HERO_COUNT = 29;
const heroSrc = (n: number) =>
  `/brand/helden/zufall/${String(n).padStart(2, "0")}.webp`;

/** Dauer der Animation in Millisekunden (ca. 1,8 s). */
const DURATION = 1800;
const STORAGE_KEY = "synergie-intro-gesehen";

/**
 * Ladebild mit zufälligem Helden – nur beim allerersten Besuch der Website
 * (danach merkt sich der Browser das). Mit „Überspringen“-Knopf; entfällt,
 * wenn am Gerät „weniger Bewegung“ eingestellt ist.
 */
export const PageTransitionHero = () => {
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    try {
      if (window.localStorage.getItem(STORAGE_KEY)) return;
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ohne Speicher (z. B. blockiert) lieber kein Ladebild zeigen
      return;
    }
    setActive(1 + Math.floor(Math.random() * HERO_COUNT));
  }, []);

  useEffect(() => {
    if (active === null) return;
    const id = window.setTimeout(() => setActive(null), DURATION);
    return () => window.clearTimeout(id);
  }, [active]);

  if (active === null) return null;

  return (
    <HeroZoom
      src={heroSrc(active)}
      duration={DURATION}
      onSkip={() => setActive(null)}
    />
  );
};

/** Der Zoom-Effekt selbst – auch für die Danke-Seite verwendet. */
export const HeroZoom = ({
  src,
  duration,
  onSkip,
  skipLabel = "Überspringen",
}: {
  src: string;
  duration: number;
  onSkip: () => void;
  skipLabel?: string;
}) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center">
    <style>{`
      @keyframes synergie-hero-bg {
        0% { opacity: 0; } 15% { opacity: 1; } 80% { opacity: 1; } 100% { opacity: 0; }
      }
      @keyframes synergie-hero-zoom {
        0% { opacity: 0; transform: scale(0.55); }
        25% { opacity: 1; transform: scale(1); }
        78% { opacity: 1; transform: scale(1.04); }
        100% { opacity: 0; transform: scale(1.3); }
      }
    `}</style>
    <div
      aria-hidden="true"
      className="absolute inset-0 bg-white/80 backdrop-blur-sm"
      style={{
        animation: `synergie-hero-bg ${duration}ms ease-in-out forwards`,
      }}
      onClick={onSkip}
    />
    <div
      aria-hidden="true"
      className="relative w-[min(70vw,380px)] overflow-hidden rounded-3xl shadow-2xl ring-4 ring-synergy-light-blue/60"
      style={{
        animation: `synergie-hero-zoom ${duration}ms cubic-bezier(.2,.8,.2,1) forwards`,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="block h-auto max-h-[70vh] w-full object-cover"
      />
      <AiLabel />
    </div>
    <button
      type="button"
      onClick={onSkip}
      className="absolute bottom-8 right-8 rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-synergy-dark-grey shadow ring-1 ring-black/10 hover:bg-white"
    >
      {skipLabel} ✕
    </button>
  </div>
);

export default PageTransitionHero;
