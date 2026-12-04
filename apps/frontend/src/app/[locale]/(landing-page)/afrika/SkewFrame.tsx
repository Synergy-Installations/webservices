"use client";

import { useEffect, useRef, useState } from "react";

type Pt = [number, number];

/** Pfad eines Vielecks mit runden Ecken (Radius r; optional nur Ecke „only“). */
const roundedPath = (pts: Pt[], r: number, only?: number) => {
  const n = pts.length;
  const seg = (a: Pt, b: Pt, d: number): Pt => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const k = Math.min(d, len / 2) / len;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  let d = "";
  pts.forEach((c, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const rr = only === undefined || only === i ? r : 0;
    const a = seg(c, prev, rr);
    const b = seg(c, next, rr);
    d += `${i ? "L" : "M"}${a[0]},${a[1]} Q${c[0]},${c[1]} ${b[0]},${b[1]} `;
  });
  return `${d}Z`;
};

/**
 * MaMwaRi-Rahmen innerhalb eines runden Blocks: Farbe rechts unten am
 * stärksten (w Pixel), läuft bis ganz in die Ecken rechts oben und links
 * unten auf null aus. Ohne JavaScript bleibt der Block einfach ohne Farbe.
 */
export const SkewFrame = ({
  color,
  w,
  r,
}: {
  color: string;
  w: number;
  r: number;
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [clip, setClip] = useState<string>();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const W = el.offsetWidth;
      const H = el.offsetHeight;
      if (!W || !H) return;
      const outer = `M-6,-6 L${W + 6},-6 L${W + 6},${H + 6} L-6,${H + 6} Z`;
      // Innenfläche ragt oben/links etwas über den Rand hinaus, damit dort
      // keine Farbe durchschimmert; nur die Ecke rechts unten ist rund.
      const inner = roundedPath(
        [
          [-3, -3],
          [W + 0.5, -1],
          [W - w, H - w],
          [-3, H + 0.5],
        ],
        r,
        2,
      );
      setClip(`path(evenodd, "${outer} ${inner}")`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, r]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10"
      style={{
        background: color,
        clipPath: clip,
        visibility: clip ? "visible" : "hidden",
      }}
    />
  );
};
