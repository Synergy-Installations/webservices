"use client";

import { useEffect, useRef, useState } from "react";

type Pt = [number, number];

/** Pfad eines Vielecks mit runden Ecken (Radius r). */
const roundedPath = (pts: Pt[], r: number) => {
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
    const a = seg(c, prev, r);
    const b = seg(c, next, r);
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
      const outer = `M-2,-2 L${W + 2},-2 L${W + 2},${H + 2} L-2,${H + 2} Z`;
      const inner = roundedPath(
        [
          [0, 0],
          [W, 0],
          [W - w, H - w],
          [0, H],
        ],
        r,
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
