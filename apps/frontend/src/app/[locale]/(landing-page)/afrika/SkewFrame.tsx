"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Farbfläche hinter einem runden Block (MaMwaRi-Rahmen): eine Kopie des
 * Blocks, leicht schräg gezogen. Dadurch ist die Farbe rechts unten am
 * stärksten und läuft nach rechts oben und links unten bis auf null aus –
 * mit runden, kantenlosen Ecken. Ohne JavaScript liegt die Kopie genau
 * hinter dem Block und ist unsichtbar.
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
  const [transform, setTransform] = useState<string>();

  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const update = () => {
      const W = box.clientWidth - w;
      const H = box.clientHeight - w;
      if (W > 0 && H > 0)
        setTransform(`matrix(1, ${w / W}, ${w / H}, 1, 0, 0)`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(box);
    return () => ro.disconnect();
  }, [w]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="absolute left-0 top-0"
      style={{
        width: `calc(100% - ${w}px)`,
        height: `calc(100% - ${w}px)`,
        borderRadius: r,
        background: color,
        transformOrigin: "0 0",
        transform,
      }}
    />
  );
};
